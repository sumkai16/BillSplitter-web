import { test, expect, admin, ok, createUser, createBill, login } from './helpers'

const PHONES = [{ width: 320, height: 568 }, { width: 375, height: 740 }, { width: 430, height: 932 }]

async function expectNoSidewaysScroll(page, where) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(extra, `${where}: pixels wider than the phone screen`).toBeLessThanOrEqual(0)
}

async function expectInsideScreen(page, locator) {
  const box = await locator.boundingBox()
  const { width } = page.viewportSize()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
}

async function fullBill() {
  const people = await Promise.all(['Maximiliano', 'Bernadette', 'Christopher'].map(createUser))
  const [host, ben, cat] = people
  const bill = await createBill(host, [ben, cat], 'Weekend trip to Siargao with the whole barkada')
  for (const [category, amount] of [['food', 123456.75], ['transport', 4500]]) {
    const expense = await ok(admin.from('expenses')
      .insert({ bill_id: bill.id, name: 'Seafood lunch by the beach', amount, paid_by: host.id, category }).select().single())
    await ok(admin.from('expense_splits').insert(
      people.map((p) => ({ expense_id: expense.id, user_id: p.id, amount: amount / 3 }))))
  }
  return { host, bill }
}

for (const viewport of PHONES) {
  test.describe(`${viewport.width}px phone`, () => {
    test.use({ viewport })

    test('public pages fit', async ({ page }) => {
      for (const path of ['/landing', '/login', '/register', '/join', '/forgot-password']) {
        await page.goto(path)
        await expect(page.locator('button, a').first()).toBeVisible()
        await expectNoSidewaysScroll(page, path)
      }
    })

    test('signed-in pages fit, including every bill tab', async ({ page }) => {
      const { host, bill } = await fullBill()
      await login(page, host)
      for (const path of ['/dashboard', '/archive', '/profile', `/bills/${bill.id}`]) {
        await page.goto(path)
        await expect(page.locator('h1:visible, h2:visible').first()).toBeVisible()
        await expectNoSidewaysScroll(page, path)
      }
      await expect(page.getByText('₱123,456.75').first()).toBeVisible()
      await expectInsideScreen(page, page.getByText('₱123,456.75').first())
      await expect(page.getByRole('button', { name: 'Add Expense' })).toBeInViewport({ ratio: 1 })
      for (const tab of [/^Members/, /^Balances/]) {
        await page.getByRole('button', { name: tab }).click()
        await expectInsideScreen(page, page.getByRole('button', { name: tab }))
        await expectNoSidewaysScroll(page, String(tab))
      }
      await expectInsideScreen(page, page.getByText('+₱85,304.50'))
    })

    test('add expense with a custom split can be scrolled to its button', async ({ page }) => {
      const { host, bill } = await fullBill()
      await login(page, host)
      await page.goto(`/bills/${bill.id}`)
      await page.getByRole('button', { name: 'Add Expense' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByPlaceholder('0.00').fill('90')
      await dialog.getByRole('button', { name: 'Custom split' }).click()
      const box = await dialog.boundingBox()
      expect(box.y).toBeGreaterThanOrEqual(0)
      await dialog.getByRole('button', { name: 'Add Expense' }).scrollIntoViewIfNeeded()
      await expect(dialog.getByRole('button', { name: 'Add Expense' })).toBeInViewport({ ratio: 1 })
    })
  })
}

test.describe('phone', () => {
  test.use({ viewport: PHONES[1] })

  test('landing menu opens, links work, and it closes', async ({ page }) => {
    await page.goto('/landing')
    await page.getByRole('button', { name: 'Open menu' }).click()
    const menu = page.getByRole('navigation', { name: 'Main' })
    await menu.getByRole('link', { name: 'Features' }).click()
    await expect(menu).toBeHidden()
    await page.getByRole('button', { name: 'Open menu' }).click()
    await menu.getByRole('link', { name: 'Sign In' }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test('the first bill shows on the dashboard without much scrolling', async ({ page }) => {
    const host = await createUser()
    const bill = await createBill(host)
    await login(page, host)
    const card = page.getByRole('button', { name: bill.name })
    await expect(card).toBeVisible()
    expect((await card.boundingBox()).y).toBeLessThan(PHONES[1].height)
  })
})
