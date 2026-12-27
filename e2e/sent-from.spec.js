import { test, expect, admin, ok, createUser, createBill, publicClient, signedInClient, login } from './helpers'
import { calculateBalances, calculateSettlements } from '../src/utils/settlement'

const nobody = '00000000-0000-0000-0000-000000000000'
const STALE = 'balances have changed'

async function addDebt(bill, payerId, debts) {
  const amount = Object.values(debts).reduce((a, b) => a + b, 0)
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Villa', amount, paid_by: payerId, created_by: bill.host_id }).select().single())
  await ok(admin.from('expense_splits').insert(
    Object.entries(debts).map(([user_id, owed]) => ({ expense_id: expense.id, user_id, amount: owed }))))
}

/** Dray owes Rica 500. Axcee owes nothing and Hana, the host, is not involved. */
async function drayOwesRica() {
  const [hana, dray, rica, axcee] = await Promise.all(['Hana', 'Dray', 'Rica', 'Axcee'].map(createUser))
  const bill = await createBill(hana, [dray, rica, axcee])
  await addDebt(bill, rica.id, { [dray.id]: 500 })
  return { hana, dray, rica, axcee, bill }
}

const payCall = (bill, from, to) => (client, amount, more = {}) =>
  client.rpc('record_payment', { p_bill: bill.id, p_from: from.id, p_to: to.id, p_amount: amount, ...more })
const viaOf = (person, owed = true) => ({ p_via: person.id, p_via_method: 'maya', p_via_owed: owed })
const paymentsOf = (bill) => ok(admin.from('payments').select('*').eq('bill_id', bill.id))
const netOf = async (user, bill) =>
  (await ok((await signedInClient(user)).rpc('my_bills'))).find((b) => b.id === bill.id).net

async function openBalances(page, bill) {
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: 'Balances', exact: true }).click()
}

// ---------------------------------------------------------------- calculation
const people = (...ids) => ids.map((id) => ({ user_id: id }))
const expense = (paid_by, debts) => ({
  paid_by, amount: Object.values(debts).reduce((a, b) => a + b, 0),
  expense_splits: Object.entries(debts).map(([user_id, amount]) => ({ user_id, amount })),
})
const rowsOf = (members, expenses, payments = []) =>
  calculateSettlements(calculateBalances(members, expenses, payments), payments)
    .map((s) => `${s.from.user_id}>${s.to.user_id} ${s.amount}`)

test('the rest of a partial payment stays with the same person', () => {
  const members = people('ana', 'ben', 'cat', 'dan')
  const expenses = [expense('ana', { ben: 90 }), expense('dan', { ben: 10, cat: 60 })]
  expect(rowsOf(members, expenses)).toEqual(['ben>ana 90', 'ben>dan 10', 'cat>dan 60'])
  expect(rowsOf(members, expenses, [{ from_id: 'ben', to_id: 'ana', amount: 40 }]))
    .toEqual(['ben>ana 50', 'ben>dan 10', 'cat>dan 60'])
  // The expense is deleted after paying: Ana gives the money back.
  expect(rowsOf(members, expenses.slice(1), [{ from_id: 'ben', to_id: 'ana', amount: 40 }]).join())
    .toContain('ana>')
})

test('a debt of one centavo is not lost', () => {
  expect(rowsOf(people('a', 'b', 'c'), [expense('a', { c: 100.09 }), expense('b', { c: 0.01 })]))
    .toEqual(['c>a 100.09', 'c>b 0.01'])
})

test('money someone covered is owed to them, until it is paid back', () => {
  const members = people('dray', 'rica', 'axcee')
  const expenses = [expense('rica', { dray: 500 })]
  const covered = { from_id: 'dray', to_id: 'rica', amount: 200, via_id: 'axcee', via_owed: true }
  expect(rowsOf(members, expenses, [covered])).toEqual(['dray>rica 300', 'dray>axcee 200'])
  expect(rowsOf(members, expenses, [covered, { from_id: 'dray', to_id: 'axcee', amount: 50 }]))
    .toEqual(['dray>rica 300', 'dray>axcee 150'])
  expect(rowsOf(members, expenses, [{ ...covered, via_owed: false }])).toEqual(['dray>rica 300'])
})

// ---------------------------------------------------------------- database
test('the payer, the receiver and the sender can each record and undo, and nobody else', async () => {
  const { hana, dray, rica, axcee, bill } = await drayOwesRica()
  const pay = payCall(bill, dray, rica)
  const [hanaClient, ...involved] = await Promise.all([hana, dray, rica, axcee].map(signedInClient))
  const stranger = await signedInClient(await createUser('Stranger'))

  for (const [i, client] of involved.entries()) {
    await ok(pay(client, 500, viaOf(axcee)))
    const [payment] = await paymentsOf(bill)
    expect(payment).toMatchObject({ via_id: axcee.id, via_method: 'maya', via_owed: true, amount: 500 })
    for (const other of [hanaClient, stranger]) { // the host may only step in for guests
      expect((await other.rpc('undo_payment', { p_payment: payment.id })).error?.message).toContain('Only the person')
    }
    await ok(involved[(i + 1) % 3].rpc('undo_payment', { p_payment: payment.id }))
    expect(await paymentsOf(bill)).toHaveLength(0)
  }

  for (const client of [hanaClient, stranger]) {
    expect((await pay(client, 500, viaOf(axcee))).error?.message).toContain('Only the person')
  }
  expect((await pay(publicClient(), 500, viaOf(axcee))).error?.code).toBe('42501')
  // Axcee may not record a payment that has nothing to do with Axcee.
  expect((await pay(involved[2], 500)).error?.message).toContain('Only the person')
})

test('the sender must be someone else on the bill, with a known method', async () => {
  const { dray, rica, axcee, bill } = await drayOwesRica()
  const pay = payCall(bill, dray, rica)
  const client = await signedInClient(dray)
  const outsider = await createUser('Outsider')
  for (const person of [dray, rica, outsider, { id: nobody }]) {
    expect((await pay(client, 100, viaOf(person))).error?.message).toContain('someone else on this bill')
  }
  for (const p_via_method of [null, 'paypal']) {
    expect((await pay(client, 100, { ...viaOf(axcee), p_via_method })).error?.message).toContain('how the money was sent')
  }
  for (const amount of [0, -1, 500.01, null]) {
    expect((await pay(client, amount, viaOf(axcee))).error?.message).toContain(STALE)
  }
  expect(await paymentsOf(bill)).toHaveLength(0)
})

test('the dashboard agrees with the bill, covered or paid back', async () => {
  const { dray, rica, axcee, bill } = await drayOwesRica()
  const pay = payCall(bill, dray, rica)
  const client = await signedInClient(dray)
  const nets = () => Promise.all([dray, rica, axcee].map((p) => netOf(p, bill)))

  await ok(pay(client, 200, viaOf(axcee)))
  expect(await nets()).toEqual([-500, 300, 200])
  await ok(pay(client, 100, viaOf(axcee, false)))
  expect(await nets()).toEqual([-400, 200, 200])
  await ok(payCall(bill, dray, axcee)(client, 200)) // paying back is a normal payment
  expect(await nets()).toEqual([-200, 200, 0])

  const data = await ok(client.rpc('get_bill', { p_bill: bill.id }))
  const balances = calculateBalances(data.members, data.expenses, data.payments)
  expect([dray, rica, axcee].map((p) => balances.find((b) => b.key === p.id).net)).toEqual(await nets())
})

test('the same partial payment saves once, from one person or two', async () => {
  const { dray, rica, axcee, bill } = await drayOwesRica()
  await addDebt(bill, rica.id, { [axcee.id]: 400 }) // Rica is owed more than Dray owes
  const pay = payCall(bill, dray, rica)
  const [drayClient, ricaClient, axceeClient] = await Promise.all([dray, rica, axcee].map(signedInClient))

  for (const more of [{}, viaOf(axcee)]) {
    const p_already_paid = (await paymentsOf(bill)).reduce((sum, p) => sum + p.amount, 0)
    const saves = await Promise.all([drayClient, drayClient, ricaClient].map((c) => pay(c, 40, { p_already_paid, ...more })))
    expect(saves.filter((r) => !r.error)).toHaveLength(1)
    expect(saves.find((r) => r.error).error.message).toContain(STALE)
  }
  // Somebody else paying Rica does not get in the way.
  await ok(payCall(bill, axcee, rica)(axceeClient, 100, { p_already_paid: 0 }))
  await ok(pay(drayClient, 40, { p_already_paid: 80 }))
  // The call without the new fields, as older open tabs send it, still works.
  await ok(pay(drayClient, 40))
  expect(await paymentsOf(bill)).toHaveLength(5)
})

test('someone whose account sent a payment cannot leave or be removed', async () => {
  const { hana, dray, rica, axcee, bill } = await drayOwesRica()
  await ok(payCall(bill, dray, rica)(await signedInClient(dray), 500, viaOf(axcee, false)))
  expect((await (await signedInClient(axcee)).rpc('leave_bill', { p_bill: bill.id })).error?.message).toContain('cannot leave')
  const { id } = await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id).eq('user_id', axcee.id).single())
  expect((await (await signedInClient(hana)).rpc('remove_member', { p_member: id })).error?.message).toContain('recorded payments')
})

test('naming someone as the sender does not reveal their payment details', async () => {
  const { dray, rica, hana, bill } = await drayOwesRica()
  await ok(admin.from('profiles').update({ gcash: '0917 000 2222' }).eq('id', hana.id))
  const client = await signedInClient(dray)
  await ok(payCall(bill, dray, rica)(client, 500, viaOf(hana)))
  const { members } = await ok(client.rpc('get_bill', { p_bill: bill.id }))
  expect(members.find((m) => m.user_id === hana.id).pay).toBeNull()
})

// ---------------------------------------------------------------- screens
test('Dray pays Rica with Axcee’s Maya, and then owes Axcee', async ({ page }) => {
  const { dray, bill } = await drayOwesRica()
  await login(page, dray)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Record payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Record payment' })
  await expect(dialog.getByText('Sent from your own account')).toBeVisible()
  await dialog.getByRole('button', { name: /Change/ }).click()
  await dialog.getByLabel('Sent from').selectOption({ label: 'Axcee User' })
  await expect(dialog.getByLabel('Sent from').locator('option')).toHaveText(['You', 'Hana User', 'Axcee User'])
  await expect(dialog.getByText('Have you paid Axcee back?')).toBeVisible()
  await expect(dialog.getByText('Rica gets ₱500.00. You will owe Axcee ₱500.00.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Paid partially' }).click()
  await dialog.getByLabel('Amount paid').fill('200')
  await expect(dialog.getByText('Rica gets ₱200.00. You will owe Axcee ₱200.00.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Save payment' }).click()

  await expect(page.getByText('Payment saved. You now owe Axcee ₱200.00.')).toBeVisible()
  await expect(page.getByText("Dray User paid Rica User ₱200.00 using Axcee User's Maya")).toBeVisible()
  await expect(page.getByText('Covered by Axcee')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'You pay Rica User' })).toContainText('₱300.00')
  await expect(page.getByRole('listitem').filter({ hasText: 'You pay Axcee User' })).toContainText('₱200.00')

  await page.getByRole('listitem').filter({ hasText: 'You pay Axcee User' }).getByRole('button', { name: 'Record payment' }).click()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Dray User paid Axcee User ₱200.00')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You owe Rica ₱300.00' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByText('Dray User paid Axcee User ₱200.00')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click() // one Undo takes back all of it
  await expect(page.getByRole('heading', { name: 'You owe Rica ₱500.00' })).toBeVisible()
})

test('Rica records it as already paid back', async ({ page }) => {
  const { rica, bill } = await drayOwesRica()
  await login(page, rica)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText("Sent from Dray's own account")).toBeVisible()
  await page.getByRole('button', { name: /Change/ }).click()
  await page.getByLabel('Sent from').selectOption({ label: 'Axcee User' })
  await page.getByLabel('Using').selectOption({ label: 'Cash' })
  await expect(page.getByText('Has Dray paid Axcee back?')).toBeVisible()
  await page.getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(page.getByText('You get ₱500.00. Dray will owe Axcee nothing for it.')).toBeVisible()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
  await expect(page.getByText("Dray User paid Rica User ₱500.00 using Axcee User's cash")).toBeVisible()
})

test('Axcee, who is not part of the debt, records it from their own account', async ({ page }) => {
  const { axcee, bill } = await drayOwesRica()
  await login(page, axcee)
  await openBalances(page, bill)
  await expect(page.getByRole('button', { name: 'Record payment' })).toHaveCount(0)
  await page.getByRole('button', { name: 'I paid for Dray' }).click()
  await expect(page.getByLabel('Sent from').locator('option')).toHaveText(['You'])
  await expect(page.getByText('Has Dray paid you back?')).toBeVisible()
  await expect(page.getByText('Rica gets ₱500.00. Dray will owe you ₱500.00.')).toBeVisible()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByRole('heading', { name: 'Dray owes you ₱500.00' })).toBeVisible()
  await expect(page.getByText('Dray User pays you')).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByText('You are owed ₱500.00').first()).toBeVisible()
})

test('a guest can be the sender, and the host records and undoes it', async ({ page }) => {
  const { hana, bill } = await drayOwesRica()
  await ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'Gina' }))
  await login(page, hana)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'I paid for Dray' }).click()
  await expect(page.getByLabel('Sent from').locator('option')).toHaveText(['You', 'Gina'])
  await page.getByLabel('Sent from').selectOption({ label: 'Gina' })
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText("Dray User paid Rica User ₱500.00 using Gina's Maya")).toBeVisible()
  await expect(page.getByText('Dray User pays Gina')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Dray User pays Rica User')).toBeVisible()
})

test('a form left open too long does not save the payment again', async ({ page }) => {
  const { dray, rica, bill } = await drayOwesRica()
  await login(page, dray)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Record payment' }).click()
  await page.getByRole('button', { name: 'Paid partially' }).click()
  await page.getByLabel('Amount paid').fill('40')
  await ok(payCall(bill, dray, rica)(await signedInClient(rica), 40)) // Rica records the same 40 first
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('The balances have changed')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'You owe Rica ₱460.00' })).toBeVisible()
  expect(await paymentsOf(bill)).toHaveLength(1)
})
