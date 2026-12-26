import { test, expect, admin, ok, createUser, createBill, login } from './helpers'

async function debtBill() {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  const bill = await createBill(ana, [ben])
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Villa', amount: 2100, paid_by: ana.id }).select().single())
  await ok(admin.from('expense_splits').insert([ana, ben].map((p) => ({ expense_id: expense.id, user_id: p.id, amount: 1050 }))))
  return { ana, ben, bill }
}

test('the person who owes sees it first, marks it paid, and can undo', async ({ page }) => {
  const { ben, bill } = await debtBill()
  await login(page, ben)
  await expect(page.getByText('You owe ₱1,050.00').first()).toBeVisible()
  await page.getByRole('button', { name: bill.name }).click()
  await expect(page.getByRole('heading', { name: 'You owe Ana ₱1,050.00' })).toBeVisible()

  await page.getByRole('button', { name: 'Settle up' }).click()
  await page.getByRole('button', { name: 'Mark as paid' }).click()
  await page.getByRole('button', { name: 'Save payment' }).click() // the full amount is filled in
  await expect(page.getByRole('heading', { name: "You're all settled up" })).toBeVisible()
  await expect(page.getByText('Ben User paid Ana User')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: "You're all settled up" })).toBeVisible()

  await page.getByRole('button', { name: 'Balances', exact: true }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'You owe Ana ₱1,050.00' })).toBeVisible()
})

test('the person who is owed sees who owes them', async ({ page }) => {
  const { ana, bill } = await debtBill()
  await login(page, ana)
  await expect(page.getByText('You are owed ₱1,050.00').first()).toBeVisible()
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('heading', { name: 'Ben owes you ₱1,050.00' })).toBeVisible()
})

test('a guest sees what they owe but cannot mark it', async ({ page }) => {
  const host = await createUser('Ana')
  const bill = await createBill(host)
  await page.goto(`/join?code=${bill.code}`)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByPlaceholder('Enter your email').fill(`g${bill.code}@example.com`)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByPlaceholder('First Name').fill('Gina')
  await page.getByPlaceholder('Last Name').fill('Guest')
  await page.getByRole('button', { name: 'Join Bill' }).click()
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible()

  const { guest_id } = await ok(admin.from('bill_members').select('guest_id').eq('bill_id', bill.id).eq('member_type', 'guest').single())
  const expense = await ok(admin.from('expenses').insert({ bill_id: bill.id, name: 'x', amount: 80, paid_by: host.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: expense.id, user_id: guest_id, amount: 80 }))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'You owe Ana ₱80.00' })).toBeVisible()
  await page.getByRole('button', { name: 'Settle up' }).click()
  await expect(page.getByText('How to Settle Up')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark as paid' })).toHaveCount(0)
})

test('the share link opens the join page with the code filled in', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const host = await createUser()
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: 'Share link' }).click()
  await expect(page.getByText('Invite link copied')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  await page.goto(link)
  await expect(page.getByPlaceholder('Enter invite code')).toHaveValue(bill.code)
})
