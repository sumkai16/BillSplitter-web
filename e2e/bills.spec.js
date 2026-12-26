import { test, expect, admin, ok, createUser, createBill, login, addExpense, netBalances } from './helpers'

const modalSubmit = (page, name) => page.getByRole('button', { name, exact: true }).last()

/** Host signed in on a bill with two other registered members. */
async function threePersonBill(page) {
  const [ana, ben, cat] = await Promise.all(['Ana', 'Ben', 'Cat'].map(createUser))
  const bill = await createBill(ana, [ben, cat])
  await login(page, ana)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('button', { name: 'Members (3)' })).toBeVisible()
  return { ana, ben, cat, bill }
}

test('create a bill from the dashboard, then rename it', async ({ page }) => {
  await login(page, await createUser())
  await page.getByRole('button', { name: /(create|new).*bill/i }).first().click()
  await page.getByPlaceholder('e.g. Dinner at Jollibee').fill('Jollibee')
  await modalSubmit(page, 'Create Bill').click()
  await expect(page.getByText('Bill created')).toBeVisible()
  await expect(page).toHaveURL(/\/bills\//)

  await page.getByRole('heading', { name: 'Jollibee' }).click()
  await page.locator('input').first().fill('Mang Inasal')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Bill renamed')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Mang Inasal' })).toBeVisible()
})

test('add a registered member by username and a guest by email', async ({ page }) => {
  const [host, friend] = await Promise.all([createUser('Host'), createUser('Friend')])
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: 'Members (1)' }).click()
  await page.getByRole('button', { name: 'Add Member' }).click()
  await page.getByPlaceholder('Search by username...').fill(friend.username)
  await page.getByRole('button', { name: new RegExp(friend.username) }).click()
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()

  await page.getByLabel('Add a friend by name').fill('Gina Guest')
  await page.getByRole('button', { name: 'Add their email too' }).click()
  await page.getByLabel(/Their email/).fill(`gina-${bill.code}@example.com`)
  await modalSubmit(page, 'Add').click()
  await expect(page.getByRole('button', { name: 'Members (3)' })).toBeVisible()
})

test('equal split of 100 between 3 adds up exactly and shows balances', async ({ page }) => {
  const { ana, ben, cat, bill } = await threePersonBill(page)
  await addExpense(page, { name: 'Pizza', amount: 100, paidBy: ben.name })
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Expense added')).toBeVisible()
  expect(await netBalances(bill.id)).toEqual({ [ana.id]: -3334, [ben.id]: 6667, [cat.id]: -3333 })

  await page.getByRole('button', { name: 'Balances', exact: true }).click()
  await expect(page.getByText('+₱66.67')).toBeVisible()
  await expect(page.getByText('-₱33.34')).toBeVisible()
  await expect(page.getByText('-₱33.33')).toBeVisible()
})

test('custom split must match the total', async ({ page }) => {
  const { ana, ben, cat, bill } = await threePersonBill(page)
  await addExpense(page, { name: 'Taxi', amount: 90, paidBy: ana.name })
  await page.getByRole('button', { name: 'Custom split' }).click()
  const amounts = page.getByPlaceholder('0.00')
  await expect(amounts).toHaveCount(4)
  await amounts.nth(1).fill('10')
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Split total ₱70.00 must equal ₱90.00')).toBeVisible()
  await amounts.nth(2).fill('50')
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Expense added')).toBeVisible()
  const splits = await ok(admin.from('expense_splits').select('amount, expenses!inner(bill_id)').eq('expenses.bill_id', bill.id))
  expect(splits.map((s) => s.amount).sort((a, b) => a - b)).toEqual([10, 30, 50])
  const net = await netBalances(bill.id)
  expect(net[ana.id] + net[ben.id] + net[cat.id]).toBe(0)
})

test('changing the total of a custom split keeps the split valid when switching back', async ({ page }) => {
  const { ana } = await threePersonBill(page)
  await addExpense(page, { name: 'Hotel', amount: 90, paidBy: ana.name })
  await page.getByRole('button', { name: 'Custom split' }).click()
  await page.getByPlaceholder('0.00').first().fill('120')
  await expect(page.getByText('₱30.00 remaining')).toBeVisible()
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Split total ₱90.00 must equal ₱120.00')).toBeVisible()
})

test('expense form rejects missing and negative values', async ({ page }) => {
  const { ana } = await threePersonBill(page)
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Expense name is required')).toBeVisible()
  await page.getByPlaceholder('Expense name').fill('Bad')
  await page.getByPlaceholder('0.00').fill('-5')
  await page.locator('select').first().selectOption({ label: ana.name })
  await modalSubmit(page, 'Add Expense').click()
  await expect(page.getByText('Enter a valid amount')).toBeVisible()
})

test('edit and delete an expense', async ({ page }) => {
  const { ana, bill } = await threePersonBill(page)
  await addExpense(page, { name: 'Coffee', amount: 30, paidBy: ana.name })
  await modalSubmit(page, 'Add Expense').click()
  await page.getByRole('heading', { name: 'Coffee' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByPlaceholder('0.00').first().fill('60')
  await page.getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByText('Expense updated')).toBeVisible()
  expect((await netBalances(bill.id))[ana.id]).toBe(4000)

  await page.getByRole('heading', { name: 'Coffee' }).click()
  await page.getByRole('button', { name: 'Delete expense' }).click()
  await page.getByRole('button', { name: 'Yes, Delete' }).click()
  await expect(page.getByText('Expense deleted')).toBeVisible()
  expect(await netBalances(bill.id)).toEqual({})
})

test('archive a bill, then restore it', async ({ page }) => {
  const host = await createUser()
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Archive bill' }).click()
  await page.getByRole('button', { name: 'Yes, Archive' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await page.goto('/archive')
  await expect(page.getByText(bill.name)).toBeVisible()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Bill restored to active')).toBeVisible()
  await page.goto('/dashboard')
  await expect(page.getByText(bill.name).first()).toBeVisible()
})

test('standard plan: a sixth bill opens the upgrade prompt', async ({ page }) => {
  const host = await createUser()
  await Promise.all(Array.from({ length: 5 }, () => createBill(host)))
  await login(page, host)
  await expect(page.getByText(/5\s*\/\s*5/).first()).toBeVisible()
  await page.getByRole('button', { name: /(create|new).*bill/i }).first().click()
  await expect(page.getByPlaceholder('e.g. Dinner at Jollibee')).toBeHidden()
  await expect(page.getByText(/upgrade|premium/i).first()).toBeVisible()
})

test('standard plan: a bill holds 15 people and no more', async ({ page }) => {
  const [host, extra] = await Promise.all([createUser('Host'), createUser('Extra')])
  const bill = await createBill(host)
  const guests = await ok(admin.from('guests')
    .insert(Array.from({ length: 14 }, (_, i) => ({ first_name: `Guest${i + 1}`, last_name: '' }))).select('id'))
  await ok(admin.from('bill_members').insert(
    guests.map((g) => ({ bill_id: bill.id, guest_id: g.id, role: 'member', member_type: 'guest' }))))
  const { error } = await admin.from('bill_members')
    .insert({ bill_id: bill.id, user_id: extra.id, role: 'member', member_type: 'registered' })
  expect(error?.message).toBe('This bill is full')
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('button', { name: 'Members (15)' })).toBeVisible()
})

test('a registered member sees a bill they were added to', async ({ page }) => {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  await login(page, member)
  await expect(page.getByText('Active Bills').first()).toBeVisible()
  await expect(page.getByText(bill.name).first()).toBeVisible()
  await expect(page.getByText('Shared with you')).toBeVisible()
  await expect(page.getByTitle('Archive bill')).toHaveCount(0)
})

test('a member who is not the host adds expenses but only changes their own', async ({ page }) => {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  const theirs = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Host lunch', amount: 20, paid_by: host.id, created_by: host.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: theirs.id, user_id: member.id, amount: 20 }))
  await login(page, member)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename bill' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Host lunch' }).click()
  await expect(page.getByText('Expense Details')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Delete expense' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await addExpense(page, { name: 'My snack', amount: 50, paidBy: member.name })
  await modalSubmit(page, 'Add Expense').click()
  await page.getByRole('button', { name: 'My snack' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Expense name').fill('My merienda')
  await page.getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByRole('button', { name: 'My merienda' })).toBeVisible()
})

test('remove a member, but not one with expenses', async ({ page }) => {
  const { ana, ben, bill } = await threePersonBill(page)
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Lunch', amount: 20, paid_by: ana.id }).select().single())
  await ok(admin.from('expense_splits').insert({ expense_id: expense.id, user_id: ben.id, amount: 20 }))
  await page.getByRole('button', { name: 'Members (3)' }).click()
  const remove = async (name) => {
    await page.getByText(name, { exact: true }).locator('xpath=ancestor::div[contains(@class,"p-4")][1]').getByRole('button').click()
    await page.getByRole('button', { name: 'Yes, Remove' }).click()
  }
  await remove('Ben User')
  await expect(page.getByText('Cannot remove a member with existing expenses')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await remove('Cat User')
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
  await expect(page.getByText(bill.code)).toHaveCount(0)
})
