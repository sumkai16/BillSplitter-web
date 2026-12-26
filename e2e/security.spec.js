// Talks to the database directly with the public key, skipping the app's own checks.
import { test, expect, admin, ok, createUser, createBill, publicClient, signedInClient, uid } from './helpers'

const TABLES = ['profiles', 'guests', 'bills', 'bill_members', 'expenses', 'expense_splits', 'guest_sessions', 'payments', 'login_failures']

async function billWithExpense() {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Dinner', amount: 100, paid_by: host.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: expense.id, user_id: member.id, amount: 100 }))
  return { host, member, bill }
}

const joinGuest = (client, bill, email = `${uid()}@example.com`) => ok(client.rpc('join_as_guest', {
  p_code: bill.code, p_email: email, p_first_name: 'Gina', p_last_name: 'Guest',
}))

test('signed-out visitors cannot read or write any table', async () => {
  const { host, bill } = await billWithExpense()
  const anon = publicClient()
  for (const table of TABLES) {
    const { data, error } = await anon.from(table).select('*')
    expect(error?.code, `${table}: ${data?.length} rows`).toBe('42501')
  }
  const member = await anon.from('bill_members').insert({ bill_id: bill.id, user_id: host.id, member_type: 'registered' })
  expect(member.error?.code).toBe('42501')
  expect(await ok(anon.rpc('get_bill', { p_bill: bill.id }))).toBeNull()
  expect(await ok(anon.rpc('get_bill', { p_bill: bill.id, p_token: 'guess' }))).toBeNull()
  for (const [fn, args] of [
    ['search_users', { p_query: 'user' }], ['bill_for_code', { p_code: bill.code }], ['join_bill', { p_code: bill.code }],
  ]) expect((await anon.rpc(fn, args)).error?.code, fn).toBe('42501')
})

test('a stranger with an account sees nothing of a bill and cannot change it', async () => {
  const { bill } = await billWithExpense()
  const stranger = await createUser('Stranger')
  const client = await signedInClient(stranger)
  expect((await ok(client.from('profiles').select('id'))).map((p) => p.id)).toEqual([stranger.id])
  for (const table of ['bills', 'bill_members', 'expenses', 'expense_splits']) {
    expect(await ok(client.from(table).select('id')), table).toEqual([])
  }
  expect(await ok(client.rpc('get_bill', { p_bill: bill.id }))).toBeNull()
  expect((await client.from('bill_members')
    .insert({ bill_id: bill.id, user_id: stranger.id, role: 'member', member_type: 'registered' })).error?.code).toBe('42501')
  expect((await client.from('expenses')
    .insert({ bill_id: bill.id, name: 'x', amount: 1, paid_by: stranger.id })).error?.code).toBe('42501')
  expect(await ok(client.from('bills').update({ name: 'hacked' }).eq('id', bill.id).select())).toEqual([])
})

test('a member can read the bill but not change it or see emails', async () => {
  const { host, member, bill } = await billWithExpense()
  const guestEmail = `${uid()}@example.com`
  await joinGuest(publicClient(), bill, guestEmail)
  const client = await signedInClient(member)
  const text = JSON.stringify(await ok(client.rpc('get_bill', { p_bill: bill.id })))
  expect(text).toContain('Dinner')
  expect(text).not.toContain(host.email)
  expect(text).not.toContain(guestEmail)
  expect(await ok(client.from('expenses').delete().eq('bill_id', bill.id).select())).toEqual([])
  expect(await ok(client.from('bills').update({ status: 'archived' }).eq('id', bill.id).select())).toEqual([])
  expect((await client.rpc('add_guest', {
    p_bill: bill.id, p_first_name: 'A', p_last_name: 'B', p_email: 'a@example.com',
  })).error?.message).toBe('Only the host can add members')
})

test('a guest token opens one bill only, and stops when it expires or the guest is removed', async () => {
  const { host, bill } = await billWithExpense()
  const other = await createBill(host)
  const anon = publicClient()
  const email = `${uid()}@example.com`
  const { token } = await joinGuest(anon, bill, email)
  const open = (id) => ok(anon.rpc('get_bill', { p_bill: id, p_token: token }))
  expect((await open(bill.id)).bill.name).toBe(bill.name)
  expect(await open(other.id)).toBeNull()

  const guest = await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id).eq('member_type', 'guest').single())
  await ok(admin.from('guest_sessions').update({ expires_at: '2020-01-01' }).eq('member_id', guest.id))
  expect(await open(bill.id)).toBeNull()

  await ok(admin.from('guest_sessions').update({ expires_at: '2099-01-01' }).eq('member_id', guest.id))
  expect(await open(bill.id)).not.toBeNull()
  await ok((await signedInClient(host)).rpc('remove_member', { p_member: guest.id }))
  expect(await open(bill.id)).toBeNull()
})

test('users cannot upgrade themselves, spoof an email or backdate a bill', async () => {
  const user = await createUser()
  const client = await signedInClient(user)
  for (const change of [{ account_type: 'premium' }, { email: 'boss@example.com' }]) {
    expect((await client.from('profiles').update(change).eq('id', user.id)).error?.code).toBe('42501')
  }
  expect((await client.from('bills')
    .insert({ name: 'x', code: 'ABCDEF', host_id: user.id, created_at: '2020-01-01' })).error?.code).toBe('42501')
})

test('plan limits hold when many requests arrive at once', async () => {
  const [host, a, b, c] = await Promise.all(['H', 'A', 'B', 'C'].map(createUser))
  const client = await signedInClient(host)
  const code = () => uid().slice(0, 6).toUpperCase().padEnd(6, 'X')
  const bills = await Promise.all(Array.from({ length: 8 }, () =>
    client.from('bills').insert({ name: 'x', code: code(), host_id: host.id }).select().single()))
  const made = bills.filter((r) => !r.error)
  expect(made).toHaveLength(5)

  const bill = made[0].data
  const joins = await Promise.all([a, b, c].map(async (u) => (await signedInClient(u)).rpc('join_bill', { p_code: bill.code })))
  expect(joins.filter((r) => !r.error)).toHaveLength(2)
  expect(joins.find((r) => r.error).error.message).toBe('This bill is full')
})

test('user search returns names but never emails', async () => {
  const [me, other] = await Promise.all([createUser(), createUser('Findme')])
  const client = await signedInClient(me)
  const [found] = await ok(client.rpc('search_users', { p_query: other.username }))
  expect(Object.keys(found).sort()).toEqual(['first_name', 'id', 'last_name', 'username'])
  expect(await ok(client.rpc('search_users', { p_query: '%%' }))).toEqual([])
})

test('a removed member cannot come back with the old code', async () => {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  const [hostClient, memberClient] = await Promise.all([host, member].map(signedInClient))
  const rows = await ok(hostClient.from('bill_members').select('id, role').eq('bill_id', bill.id))
  const id = (role) => rows.find((r) => r.role === role).id
  expect((await memberClient.rpc('remove_member', { p_member: id('member') })).error).not.toBeNull()
  expect((await hostClient.rpc('remove_member', { p_member: id('host') })).error).not.toBeNull()
  await ok(hostClient.rpc('remove_member', { p_member: id('member') }))
  expect((await memberClient.rpc('join_bill', { p_code: bill.code })).error?.message).toBe('Invalid invite code')
  const { code } = await ok(hostClient.from('bills').select('code').eq('id', bill.id).single())
  expect(code).toMatch(/^[A-Z0-9]{8}$/)
})

test('an unconfirmed sign-up does not stop the real owner joining as a guest', async () => {
  const bill = await createBill(await createUser('Host'))
  const email = `${uid()}@example.com`
  await ok(admin.auth.admin.createUser({ email, password: 'Passw0rd!', user_metadata: { username: uid() } }))
  expect((await joinGuest(publicClient(), bill, email)).status).toBe('joined')
})

test('usernames differing only in case cannot coexist', async () => {
  const [a, b] = await Promise.all([createUser(), createUser()])
  const client = await signedInClient(b)
  const { error } = await client.from('profiles').update({ username: a.username.toUpperCase() }).eq('id', b.id)
  expect(error?.code).toBe('23505')
})

test('the host cannot save expenses that break the bill', async () => {
  const { host, bill } = await billWithExpense()
  const [other, stranger] = await Promise.all([createBill(host), createUser('Stranger')])
  const client = await signedInClient(host)
  const add = (paid_by) => client.from('expenses').insert({ bill_id: bill.id, name: 'x', amount: 10, paid_by }).select().single()
  expect((await client.from('expenses').update({ bill_id: other.id }).eq('bill_id', bill.id)).error?.code).toBe('42501')
  expect((await add(stranger.id)).error?.message).toBe('The payer is not a member of this bill')
  const expense = await ok(add(host.id))
  expect((await client.from('expense_splits').insert({ expense_id: expense.id, user_id: stranger.id, amount: 10 }))
    .error?.message).toBe('A split can only include members of this bill')
  await ok(client.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  expect((await add(host.id)).error?.message).toBe('This bill is archived')
})

test('a double click on join adds one member and shows no error', async () => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('U')])
  const bill = await createBill(host)
  const client = await signedInClient(user)
  const results = await Promise.all([1, 2, 3].map(() => client.rpc('join_bill', { p_code: bill.code })))
  expect(results.map((r) => r.error)).toEqual([null, null, null])
})

test('only the two people involved can mark a debt paid, once, and undo it', async () => {
  const { host, member, bill } = await billWithExpense() // member owes host 100
  const other = await createUser('Other')
  const [hostClient, memberClient, otherClient] = await Promise.all([host, member, other].map(signedInClient))
  await ok(otherClient.rpc('join_bill', { p_code: bill.code }))
  const pay = (client, amount, from = member.id, to = host.id) =>
    client.rpc('record_payment', { p_bill: bill.id, p_from: from, p_to: to, p_amount: amount })

  expect((await pay(publicClient(), 100)).error?.code).toBe('42501')
  expect((await pay(otherClient, 100)).error?.message).toContain('Only the person')
  expect((await hostClient.from('payments').select('id')).error?.code).toBe('42501')
  for (const amount of [0, -5, 100.01, null]) {
    expect((await pay(memberClient, amount)).error?.message, String(amount)).toContain('balances have changed')
  }
  expect((await pay(memberClient, 10, host.id, member.id)).error?.message).toContain('balances have changed')

  const clicks = await Promise.all([1, 2, 3].map(() => pay(memberClient, 100)))
  expect(clicks.filter((r) => !r.error)).toHaveLength(1)
  const { payments } = await ok(hostClient.rpc('get_bill', { p_bill: bill.id }))
  expect(payments).toHaveLength(1)
  expect((await ok(memberClient.rpc('my_bills')))[0].net).toBe(0)

  expect((await otherClient.rpc('undo_payment', { p_payment: payments[0].id })).error?.message).toContain('Only the person')
  await ok(hostClient.rpc('undo_payment', { p_payment: payments[0].id }))
  expect((await ok(memberClient.rpc('my_bills')))[0].net).toBe(-100)
})

test('the host marks payments for a guest, but not between two other members', async () => {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  await joinGuest(publicClient(), bill)
  const [hostClient, memberClient] = await Promise.all([host, member].map(signedInClient))
  const { members } = await ok(hostClient.rpc('get_bill', { p_bill: bill.id }))
  const guest = members.find((m) => m.guest_id).guest_id
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'x', amount: 50, paid_by: member.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: expense.id, user_id: guest, amount: 50 }))
  await ok(hostClient.rpc('record_payment', { p_bill: bill.id, p_from: guest, p_to: member.id, p_amount: 50 }))
  const { payments } = await ok(memberClient.rpc('get_bill', { p_bill: bill.id }))
  await ok(memberClient.rpc('undo_payment', { p_payment: payments[0].id }))

  const [a, b, c] = await Promise.all(['A', 'B', 'C'].map(createUser))
  const second = await createBill(a, [b, c])
  const debt = await ok(admin.from('expenses')
    .insert({ bill_id: second.id, name: 'x', amount: 50, paid_by: b.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: debt.id, user_id: c.id, amount: 50 }))
  expect((await (await signedInClient(a)).rpc('record_payment', {
    p_bill: second.id, p_from: c.id, p_to: b.id, p_amount: 50,
  })).error?.message).toContain('Only the person')
})

test('a username gives its email only with the right password, and guessing is limited', async () => {
  const user = await createUser()
  const lookup = (password, name = user.username) =>
    publicClient().rpc('email_for_login', { p_username: name, p_password: password })
  expect((await lookup('Wrong123')).data).toBeNull()
  expect((await lookup('Passw0rd!', 'nobody-here')).data).toBeNull()
  expect((await lookup('Passw0rd!')).data).toBe(user.email)

  const guesses = await Promise.all(Array.from({ length: 14 }, () => lookup('Wrong123')))
  expect(guesses.filter((r) => !r.error)).toHaveLength(10)
  expect((await lookup('Passw0rd!')).error?.message).toContain('Too many tries')
  await signedInClient(user) // the email still works
})

test('a username cannot contain @ or spaces', async () => {
  const user = await createUser()
  await ok(admin.from('profiles').update({ username: `a@b ${user.username}` }).eq('id', user.id))
  expect((await ok(admin.from('profiles').select('username').eq('id', user.id).single())).username)
    .toBe(`ab${user.username}`)
})
