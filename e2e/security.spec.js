// Talks to the database directly with the public key, skipping the app's own checks.
import { test, expect, admin, ok, createUser, createBill, publicClient, signedInClient, uid } from './helpers'

const TABLES = ['profiles', 'guests', 'bills', 'bill_members', 'expenses', 'expense_splits', 'guest_sessions', 'payments', 'receipts', 'login_failures']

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

  // The host is one of the 15, and accounts and guests count together.
  const { code: invite } = made[0].data
  const members = await Promise.all([a, b, c].map(signedInClient))
  const joins = await Promise.all([
    ...members.map((m) => m.rpc('join_bill', { p_code: invite })),
    ...Array.from({ length: 17 }, (_, i) => publicClient().rpc('join_by_name', { p_code: invite, p_first_name: `Guest ${i}` })),
  ])
  expect(joins.filter((r) => !r.error)).toHaveLength(14)
  expect(new Set(joins.filter((r) => r.error).map((r) => r.error.message))).toEqual(new Set(['This bill is full']))
  expect(await ok(admin.from('bill_members').select('id').eq('bill_id', made[0].data.id))).toHaveLength(15)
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

// ---------------------------------------------------------------- easier bills
const IMAGE = 'data:image/png;base64,iVBORw0KGgo='
const nobody = '00000000-0000-0000-0000-000000000000'

const joinByName = (bill, name) => ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: name }))
const expenseBy = (payer, splits, extra = {}) => ({
  name: 'Snacks', paid_by: payer, amount: Object.values(splits).reduce((a, b) => a + b, 0),
  splits: Object.entries(splits).map(([user_id, amount]) => ({ user_id, amount })), ...extra,
})
const save = (client, bill, expense, more = {}) =>
  client.rpc('save_expense', { p_bill: bill.id, p_expense: expense, ...more })
const saved = async (expenseId) =>
  ok(admin.from('expenses').select('name, amount, expense_splits(user_id, amount)').eq('id', expenseId).maybeSingle())

/** Ana hosts, and the expense, receipt and payment details are hers. Ben owes her 100. */
async function richBill() {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  const bill = await createBill(ana, [ben])
  const [anaClient, benClient] = await Promise.all([ana, ben].map(signedInClient))
  await ok(anaClient.from('profiles').update({ gcash: '0917 000 1111', pay_qr: IMAGE }).eq('id', ana.id))
  const expenseId = await ok(save(anaClient, bill, expenseBy(ana.id, { [ben.id]: 100 })))
  await ok(anaClient.rpc('set_receipt', { p_expense: expenseId, p_image: IMAGE }))
  return { ana, ben, bill, anaClient, benClient, expenseId }
}

test('strangers and signed-out visitors get nothing from the new functions', async () => {
  const { ana, ben, bill, expenseId } = await richBill()
  const guest = await joinByName(bill, 'Gina')
  const rows = await ok(admin.from('bill_members').select('id, user_id').eq('bill_id', bill.id))
  const guestRow = rows.find((m) => !m.user_id).id
  const stranger = await signedInClient(await createUser('Stranger'))

  for (const [who, client] of [['stranger', stranger], ['signed out', publicClient()]]) {
    for (const p_token of [null, 'guess', guest.token.slice(0, -1)]) {
      const refused = [
        ['save_expense', { p_bill: bill.id, p_expense: expenseBy(ana.id, { [ben.id]: 5 }), p_token }, 'You are not on this bill'],
        ['save_expense', { p_bill: bill.id, p_id: expenseId, p_expense: expenseBy(ana.id, { [ben.id]: 5 }), p_token }, 'You are not on this bill'],
        ['delete_expense', { p_id: expenseId, p_token }, 'Only the host or the person who added'],
        ['set_receipt', { p_expense: expenseId, p_image: null, p_token }, 'Only the host or the person who added'],
        ['leave_bill', { p_bill: bill.id, p_token }, 'You are not on this bill'],
      ]
      for (const [fn, args, message] of refused) {
        expect((await client.rpc(fn, args)).error?.message, `${who} ${fn}`).toContain(message)
      }
      expect(await ok(client.rpc('get_receipt', { p_expense: expenseId, p_token })), who).toBeNull()
      expect(await ok(client.rpc('get_pay_qr', { p_bill: bill.id, p_person: ana.id, p_token })), who).toBeNull()
      expect(await ok(client.rpc('get_bill', { p_bill: bill.id, p_token })), who).toBeNull()
    }
  }

  const hostOnly = [
    ['include_member', { p_member: guestRow }], ['guest_link', { p_member: guestRow }],
    ['copy_bill', { p_bill: bill.id, p_name: 'Copy' }], ['delete_bill', { p_bill: bill.id }],
  ]
  for (const [fn, args] of hostOnly) {
    expect((await publicClient().rpc(fn, args)).error?.code, fn).toBe('42501')
    for (const client of [stranger, await signedInClient(ben)]) {
      expect((await client.rpc(fn, args)).error?.message, fn).toContain('Only the host')
    }
  }
  expect((await publicClient().rpc('recent_people', { p_bill: bill.id })).error?.code).toBe('42501')
  expect(await ok(stranger.rpc('recent_people', { p_bill: bill.id }))).toEqual([])

  // All of it is still there.
  expect((await saved(expenseId)).amount).toBe(100)
  expect(await ok(admin.from('receipts').select('image').eq('expense_id', expenseId))).toHaveLength(1)
  expect(await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id))).toHaveLength(3)
})

test('the internal helpers cannot be called', async () => {
  const { ana, bill, anaClient } = await richBill()
  const [member] = await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id))
  for (const client of [publicClient(), anaClient]) {
    for (const [fn, args] of [
      ['bill_viewer', { p_bill: bill.id, p_token: 'x' }],
      ['new_guest_session', { p_member: member.id }],
      ['check_new_guest_name', { p_bill: bill.id, p_first: 'A', p_last: 'B' }],
      ['can_see_pay', { p_bill: bill.id, p_viewer: ana.id, p_person: ana.id }],
      ['bill_net', { p_bill: bill.id }],
    ]) expect((await client.rpc(fn, args)).error?.code, fn).toBe('42501')
    expect((await client.from('receipts').select('*')).error?.code).toBe('42501')
  }
})

test('people can change only the expenses they added, and the host can change all', async () => {
  const { ana, ben, bill, anaClient, benClient, expenseId } = await richBill()
  const { token } = await joinByName(bill, 'Gina')
  const anon = publicClient()
  const edit = expenseBy(ana.id, { [ben.id]: 1 })

  const benExpense = await ok(save(benClient, bill, expenseBy(ben.id, { [ana.id]: 20 })))
  const guestExpense = await ok(save(anon, bill, expenseBy(ben.id, { [ana.id]: 30 }), { p_token: token }))
  const byBen = {}
  const byGuest = { p_token: token }
  for (const [who, client, extra, id] of [
    ['Ben on Ana', benClient, byBen, expenseId], ['Ben on the guest', benClient, byBen, guestExpense],
    ['the guest on Ana', anon, byGuest, expenseId], ['the guest on Ben', anon, byGuest, benExpense],
  ]) {
    const before = await saved(id)
    expect((await save(client, bill, edit, { p_id: id, ...extra })).error?.message, who).toContain('can change it')
    expect((await client.rpc('delete_expense', { p_id: id, ...extra })).error?.message, who).toContain('can delete it')
    expect((await client.rpc('set_receipt', { p_expense: id, p_image: null, ...extra })).error?.message, who).toContain('can change it')
    expect(await saved(id), who).toEqual(before)
  }

  await ok(save(benClient, bill, edit, { p_id: benExpense }))
  await ok(save(anon, bill, edit, { p_id: guestExpense, p_token: token }))
  expect((await saved(guestExpense)).amount).toBe(1)
  await ok(anon.rpc('delete_expense', { p_id: guestExpense, p_token: token }))
  await ok(anaClient.rpc('delete_expense', { p_id: benExpense }))
  expect(await saved(guestExpense)).toBeNull()
  expect(await saved(benExpense)).toBeNull()

  // Nobody can sign somebody else's name under an expense.
  await ok(save(anon, bill, { ...expenseBy(ben.id, { [ana.id]: 3 }), created_by: ana.id }, { p_token: token }))
  expect(await ok(admin.from('expenses').select('id').eq('bill_id', bill.id).eq('created_by', ana.id))).toHaveLength(1)
})

test('a guest token does nothing on another bill', async () => {
  const { ana, ben, bill, anaClient, expenseId } = await richBill()
  const other = await createBill(ana, [ben])
  const { token } = await joinByName(other, 'Gina')
  const anon = publicClient()
  const attempts = [
    save(anon, bill, expenseBy(ana.id, { [ben.id]: 5 }), { p_token: token }),
    anon.rpc('delete_expense', { p_id: expenseId, p_token: token }),
    anon.rpc('set_receipt', { p_expense: expenseId, p_image: IMAGE, p_token: token }),
    anon.rpc('leave_bill', { p_bill: bill.id, p_token: token }),
  ]
  for (const { error } of await Promise.all(attempts)) expect(error?.code).toBe('P0001')
  expect(await ok(anon.rpc('get_receipt', { p_expense: expenseId, p_token: token }))).toBeNull()
  expect(await ok(anon.rpc('get_pay_qr', { p_bill: bill.id, p_person: ana.id, p_token: token }))).toBeNull()
  // Naming an expense of one bill while saving on another moves nothing.
  expect((await save(anaClient, other, expenseBy(ana.id, { [ben.id]: 5 }), { p_id: expenseId })).error?.message).toContain('can change it')
  expect((await saved(expenseId)).amount).toBe(100)
})

test('payment details show only to their owner and to people who owe', async () => {
  const { ana, ben, bill, anaClient, benClient } = await richBill()
  const cat = await createUser('Cat')
  const catClient = await signedInClient(cat)
  await ok(catClient.rpc('join_bill', { p_code: bill.code }))
  const { token } = await joinByName(bill, 'Gina')
  const anon = publicClient()
  await ok(benClient.from('profiles').update({ maya: '0918 222 3333', pay_qr: IMAGE }).eq('id', ben.id))

  const sees = async (client, person, p_token = null) => {
    const { members } = await ok(client.rpc('get_bill', { p_bill: bill.id, p_token }))
    const inBill = Boolean(members.find((m) => m.user_id === person.id).pay)
    const qr = Boolean(await ok(client.rpc('get_pay_qr', { p_bill: bill.id, p_person: person.id, p_token })))
    expect(qr).toBe(inBill)
    return qr
  }
  expect(await sees(anaClient, ana)).toBe(true) // her own
  expect(await sees(benClient, ana)).toBe(true) // he owes her
  expect(await sees(anaClient, ben)).toBe(false) // he owes, so nobody has to pay him
  expect(await sees(catClient, ana)).toBe(false) // she owes nothing
  expect(await sees(anon, ana, token)).toBe(false)

  const { members } = await ok(anon.rpc('get_bill', { p_bill: bill.id, p_token: token }))
  const guest = members.find((m) => m.guest_id).guest_id
  await ok(save(anaClient, bill, expenseBy(ana.id, { [guest]: 10 })))
  expect(await sees(anon, ana, token)).toBe(true)
  expect(await sees(anon, ben, token)).toBe(false)

  await ok(benClient.rpc('record_payment', { p_bill: bill.id, p_from: ben.id, p_to: ana.id, p_amount: 100 }))
  expect(await sees(benClient, ana)).toBe(false) // paid
  // Profiles themselves stay private.
  expect(await ok(benClient.from('profiles').select('gcash').eq('id', ana.id))).toEqual([])
  expect(await ok(benClient.from('profiles').update({ gcash: '1' }).eq('id', ana.id).select())).toEqual([])
})

test('an expense must add up and include only people on the bill', async () => {
  const { ana, ben, bill, benClient, expenseId } = await richBill()
  const stranger = await createUser('Stranger')
  const good = expenseBy(ana.id, { [ben.id]: 60, [ana.id]: 40 })
  const count = async () => (await ok(admin.from('expenses').select('id').eq('bill_id', bill.id))).length
  const before = await count()
  for (const [why, expense] of [
    ['too much', { ...good, amount: 100.01 }], ['too little', { ...good, amount: 99 }],
    ['no splits', { ...good, splits: [] }], ['splits missing', { ...good, splits: undefined }],
    ['splits not a list', { ...good, splits: 'x' }], ['null split', { ...good, splits: null }],
    ['same person twice', { ...good, splits: [{ user_id: ben.id, amount: 50 }, { user_id: ben.id, amount: 50 }] }],
    ['negative split', { ...good, splits: [{ user_id: ben.id, amount: 150 }, { user_id: ana.id, amount: -50 }] }],
    ['a split without an amount', { ...good, splits: [{ user_id: ben.id, amount: 100 }, { user_id: ana.id }] }],
    ['a split for a stranger', { ...good, splits: [{ user_id: stranger.id, amount: 100 }] }],
    ['paid by a stranger', { ...good, paid_by: stranger.id }], ['paid by nobody', { ...good, paid_by: nobody }],
    ['zero', { ...good, amount: 0, splits: [{ user_id: ben.id, amount: 0 }] }],
    ['no name', { ...good, name: '  ' }], ['unknown split type', { ...good, split_type: 'x' }],
    ['huge details', { ...good, split_type: 'items', details: { x: 'y'.repeat(20001) } }],
    ['endless amount', { ...good, amount: 'Infinity', splits: [{ user_id: ben.id, amount: 'Infinity' }] }],
  ]) expect((await save(benClient, bill, expense)).error, why).not.toBeNull()
  expect(await count()).toBe(before)

  // A refused change leaves the old split in place.
  const anaClient = await signedInClient(ana)
  expect((await save(anaClient, bill, { ...good, splits: [{ user_id: stranger.id, amount: 100 }] }, { p_id: expenseId })).error).not.toBeNull()
  expect((await saved(expenseId)).expense_splits).toEqual([{ user_id: ben.id, amount: 100 }])
})

test('receipts and QR codes must be small pictures', async () => {
  const { ana, anaClient, expenseId } = await richBill()
  for (const [why, image] of [
    ['html', 'data:text/html;base64,PHNjcmlwdD4='], ['svg', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['a link', 'https://example.com/x.png'], ['script', 'javascript:alert(1)'], ['empty', ''],
    ['html after a picture', `${IMAGE}"><script>`], ['a second line', `${IMAGE}\n<script>`],
    ['a line break', `${IMAGE}\n`], ['oversize', `data:image/png;base64,${'A'.repeat(400_000)}`],
  ]) {
    expect((await anaClient.rpc('set_receipt', { p_expense: expenseId, p_image: image })).error?.code, `receipt: ${why}`).toBe('23514')
    expect((await anaClient.from('profiles').update({ pay_qr: image }).eq('id', ana.id)).error?.code, `QR: ${why}`).toBe('23514')
  }
  for (const number of ['0917<b>', 'javascript:', '1'.repeat(21), '0917\n']) {
    expect((await anaClient.from('profiles').update({ gcash: number }).eq('id', ana.id)).error?.code, number).toBe('23514')
  }
  expect(await ok(anaClient.rpc('get_receipt', { p_expense: expenseId }))).toBe(IMAGE)
})

test('a name can be claimed once, and never again', async () => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  const hostClient = await signedInClient(host)
  await ok(hostClient.rpc('add_guest', { p_bill: bill.id, p_first_name: 'Gina' }))
  const { guests: [gina] } = await ok(publicClient().rpc('check_invite', { p_code: bill.code }))
  const claim = (code = bill.code) => publicClient().rpc('join_by_name', { p_code: code, p_guest: gina.id })

  const other = await createBill(host)
  expect((await claim(other.code)).error?.message).toContain('already taken')
  const claims = await Promise.all(Array.from({ length: 6 }, () => claim()))
  expect(claims.filter((r) => !r.error)).toHaveLength(1)
  expect((await claim()).error?.message).toContain('already taken')
  expect((await ok(publicClient().rpc('check_invite', { p_code: bill.code }))).guests).toEqual([])
  // An expired session does not free the name either.
  const { id } = await ok(admin.from('bill_members').select('id').eq('guest_id', gina.id).single())
  await ok(admin.from('guest_sessions').update({ expires_at: '2020-01-01' }).eq('member_id', id))
  expect((await claim()).error?.message).toContain('already taken')

  for (const name of ['gina', ' GINA ', 'Host User']) {
    expect((await publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: name })).error?.message, name)
      .toContain('already on this bill')
  }
  const same = await Promise.all(Array.from({ length: 5 }, () =>
    publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'Twin' })))
  expect(same.filter((r) => !r.error)).toHaveLength(1)
})

test('an archived bill cannot be changed', async () => {
  const { ana, ben, bill, anaClient, benClient, expenseId } = await richBill()
  const { token } = await joinByName(bill, 'Gina')
  const { members } = await ok(anaClient.rpc('get_bill', { p_bill: bill.id }))
  const guest = members.find((m) => m.guest_id)
  await ok(anaClient.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  const expense = expenseBy(ana.id, { [ben.id]: 5 })
  for (const [what, request] of [
    ['add', save(anaClient, bill, expense)], ['member adds', save(benClient, bill, expense)],
    ['guest adds', save(publicClient(), bill, expense, { p_token: token })],
    ['edit', save(anaClient, bill, expense, { p_id: expenseId })],
    ['delete', anaClient.rpc('delete_expense', { p_id: expenseId })],
    ['receipt', anaClient.rpc('set_receipt', { p_expense: expenseId, p_image: null })],
    ['include', anaClient.rpc('include_member', { p_member: guest.id })],
    ['add guest', anaClient.rpc('add_guest', { p_bill: bill.id, p_first_name: 'New' })],
    ['pay', benClient.rpc('record_payment', { p_bill: bill.id, p_from: ben.id, p_to: ana.id, p_amount: 1 })],
  ]) expect((await request).error?.message, what).toBe('This bill is archived')
  expect((await publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'New' })).error?.message)
    .toBe('This bill is no longer active')
  expect((await saved(expenseId)).amount).toBe(100)
})

test('deleting a bill removes everything on it and nothing else', async () => {
  const { ana, ben, bill, anaClient, benClient, expenseId } = await richBill()
  await joinByName(bill, 'Gina')
  await ok(benClient.rpc('record_payment', { p_bill: bill.id, p_from: ben.id, p_to: ana.id, p_amount: 40 }))
  const copy = await ok(anaClient.rpc('copy_bill', { p_bill: bill.id, p_name: 'Copy' }))
  const keep = await ok(save(anaClient, { id: copy }, expenseBy(ana.id, { [ben.id]: 7 })))
  const memberRows = await ok(admin.from('bill_members').select('id, guest_id').eq('bill_id', bill.id))
  const guest = memberRows.find((m) => m.guest_id)

  await ok(anaClient.rpc('delete_bill', { p_bill: bill.id }))
  for (const [table, column, value] of [
    ['bills', 'id', bill.id], ['bill_members', 'bill_id', bill.id], ['expenses', 'bill_id', bill.id],
    ['payments', 'bill_id', bill.id], ['expense_splits', 'expense_id', expenseId], ['receipts', 'expense_id', expenseId],
    ['guests', 'id', guest.guest_id], ['guest_sessions', 'member_id', guest.id],
  ]) expect(await ok(admin.from(table).select(column).eq(column, value)), table).toEqual([])

  expect((await saved(keep)).amount).toBe(7)
  const { members } = await ok(anaClient.rpc('get_bill', { p_bill: copy }))
  expect(members.map((m) => (m.guests || m.profiles).first_name).sort()).toEqual(['Ana', 'Ben', 'Gina'])
})

test('only a person with nothing on the bill can leave, and the host cannot', async () => {
  const { ana, bill, anaClient, benClient } = await richBill()
  expect((await anaClient.rpc('leave_bill', { p_bill: bill.id })).error?.message).toContain('The host cannot leave')
  expect((await benClient.rpc('leave_bill', { p_bill: bill.id })).error?.message).toContain('part of expenses')
  const { token } = await joinByName(bill, 'Gina')
  const anon = publicClient()
  const added = await ok(save(anon, bill, expenseBy(ana.id, { [ana.id]: 5 }), { p_token: token }))
  await ok(anon.rpc('leave_bill', { p_bill: bill.id, p_token: token }))
  expect(await ok(anon.rpc('get_bill', { p_bill: bill.id, p_token: token }))).toBeNull()
  expect((await anon.rpc('delete_expense', { p_id: added, p_token: token })).error?.code).toBe('P0001')
})

// Known holes in 20261227000000_easier_bills.sql. Turn these on once the database is fixed.
test('nobody can collect payment details by making up a debt to a stranger', async () => {
  const [victim, thief] = await Promise.all(['Victim', 'Thief'].map(createUser))
  await ok(admin.from('profiles').update({ gcash: '0917 000 1111', pay_qr: IMAGE }).eq('id', victim.id))
  const client = await signedInClient(thief)
  const bill = await createBill(thief)
  await ok(client.from('bill_members').insert({ bill_id: bill.id, user_id: victim.id, role: 'member', member_type: 'registered' }))
  await ok(save(client, bill, expenseBy(victim.id, { [thief.id]: 1 })))
  const { members } = await ok(client.rpc('get_bill', { p_bill: bill.id }))
  expect(members.find((m) => m.user_id === victim.id).pay).toBeNull()
  expect(await ok(client.rpc('get_pay_qr', { p_bill: bill.id, p_person: victim.id }))).toBeNull()
})

test('a member cannot save values that break the bill for everyone', async () => {
  const { ana, ben, bill, benClient } = await richBill()
  const good = expenseBy(ana.id, { [ben.id]: 2 })
  for (const [why, expense] of [
    ['NaN', { ...good, amount: 'NaN', splits: [{ user_id: ben.id, amount: 'NaN' }] }],
    ['endless date', { ...good, expense_date: 'infinity' }],
    ['huge category', { ...good, category: 'c'.repeat(100_000) }],
    ['same person twice', { ...good, splits: [{ user_id: ben.id, amount: 1 }, { user_id: ben.id.toUpperCase(), amount: 1 }] }],
  ]) expect((await save(benClient, bill, expense)).error, why).not.toBeNull()
})

test('payment details stay hidden until their owner shares them on the bill', async () => {
  const [host, payee] = await Promise.all(['Host', 'Payee'].map(createUser))
  await ok(admin.from('profiles').update({ gcash: '0917 000 1111' }).eq('id', payee.id))
  const bill = await createBill(host)
  const [hostClient, payeeClient] = await Promise.all([host, payee].map(signedInClient))
  const add = (extra) => hostClient.from('bill_members')
    .insert({ bill_id: bill.id, user_id: payee.id, role: 'member', member_type: 'registered', ...extra })
  expect((await add({ shares_pay: true })).error?.code).toBe('42501')
  await ok(add())
  expect((await hostClient.from('expenses')
    .insert({ bill_id: bill.id, name: 'x', amount: 1, paid_by: payee.id, created_by: payee.id })).error?.code).toBe('42501')
  await ok(save(hostClient, bill, expenseBy(payee.id, { [host.id]: 5 })))
  const seen = async () => (await ok(hostClient.rpc('get_bill', { p_bill: bill.id }))).members.find((m) => m.user_id === payee.id).pay
  expect(await seen()).toBeNull()
  await ok(hostClient.rpc('share_pay', { p_bill: bill.id })) // only ever shares the caller's own
  expect(await seen()).toBeNull()
  await ok(payeeClient.rpc('share_pay', { p_bill: bill.id }))
  expect((await seen()).gcash).toBe('0917 000 1111')
})

test('saving a new expense again after a lost reply does not add it twice', async () => {
  const [host, other] = await Promise.all(['Host', 'Other'].map(createUser))
  const bill = await createBill(host, [other])
  const [client, otherClient] = await Promise.all([host, other].map(signedInClient))
  const expense = { ...expenseBy(host.id, { [other.id]: 5 }), id: crypto.randomUUID() }
  await Promise.all([1, 2, 3].map(() => ok(save(client, bill, expense))))
  expect((await save(otherClient, bill, { ...expense, name: 'Taken over' })).error).not.toBeNull()
  const saved = await ok(admin.from('expenses').select('id, name').eq('bill_id', bill.id))
  expect(saved).toEqual([{ id: expense.id, name: expense.name }])
})

test('copying a guest link does not count as the guest opening the bill', async () => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  const client = await signedInClient(host)
  await ok(client.rpc('add_guest', { p_bill: bill.id, p_first_name: 'Ben' }))
  const guest = async () => (await ok(client.rpc('get_bill', { p_bill: bill.id }))).members.find((m) => m.guest_id)
  const { token } = await ok(client.rpc('guest_link', { p_member: (await guest()).id }))
  expect((await guest()).opened).toBe(false)
  await ok(publicClient().rpc('open_guest_link', { p_token: token }))
  expect((await guest()).opened).toBe(true)
  expect((await ok(client.rpc('check_invite', { p_code: bill.code }))).guests).toEqual([])
})
