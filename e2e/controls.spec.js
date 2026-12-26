import { test, expect, admin, ok, createUser, createBill, login } from './helpers'

test('Enter on Archive archives the bill and does not open it', async ({ page }) => {
  const host = await createUser()
  const bill = await createBill(host)
  await login(page, host)
  await page.getByTitle('Archive bill').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Bill archived')).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard/)
  expect((await ok(admin.from('bills').select('status').eq('id', bill.id).single())).status).toBe('archived')
})

test('a bill and an expense open from the keyboard', async ({ page }) => {
  const host = await createUser()
  const bill = await createBill(host)
  await ok(admin.from('expenses').insert({ bill_id: bill.id, name: 'Lunch', amount: 20, paid_by: host.id }))
  await login(page, host)
  await page.getByRole('button', { name: bill.name }).press('Enter')
  await expect(page).toHaveURL(new RegExp(bill.id))
  await page.getByRole('button', { name: 'Lunch' }).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Expense' })).toBeVisible()
})

test('pop-ups close with Escape, keep focus inside, and give it back', async ({ page }) => {
  const host = await createUser()
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  const opener = page.getByRole('button', { name: 'Add Expense' })
  await opener.click()
  const dialog = page.getByRole('dialog', { name: 'Add Expense' })
  await expect(dialog).toBeVisible()
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test('spending chart gives each category its own colour', async ({ page }) => {
  const host = await createUser()
  const bill = await createBill(host)
  await ok(admin.from('expenses').insert(['food', 'transport', 'accommodation', 'activities', 'shopping', 'groceries', 'other']
    .map((category) => ({ bill_id: bill.id, name: category, amount: 10, paid_by: host.id, category }))))
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  const slices = page.locator('[data-slice]')
  await expect(slices).toHaveCount(7)
  const colours = await slices.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))
  expect(colours).not.toContain('rgba(0, 0, 0, 0)')
  expect(new Set(colours).size).toBe(7)
})

test('Premium explains itself without claiming a limit was reached', async ({ page }) => {
  let alerted = false
  page.on('dialog', (d) => { alerted = true; d.dismiss() })
  await login(page, await createUser())
  await page.getByRole('button', { name: 'See Premium' }).click()
  const dialog = page.getByRole('dialog', { name: 'Splitify Premium' })
  await expect(dialog.getByText("Premium isn't available yet.")).toBeVisible()
  await dialog.getByRole('button', { name: 'Got it' }).click()
  await expect(dialog).toBeHidden()
  expect(alerted).toBe(false)
})
