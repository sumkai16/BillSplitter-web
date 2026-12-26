import { test, expect, admin, ok, uid, createUser, createBill, login, addExpense, publicClient, signedInClient } from './helpers'
import { distributeEqually, shareOut, splitByItem } from '../src/lib/split'

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const PHOTO = { name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') }
const sum = (list) => list.reduce((a, b) => a + b, 0)

/** Ana (signed in, host) on a bill with other registered members. */
async function openBill(page, others = ['Ben', 'Cat', 'Dan']) {
  const [ana, ...rest] = await Promise.all(['Ana', ...others].map(createUser))
  const bill = await createBill(ana, rest)
  await login(page, ana)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  return { ana, rest, bill }
}

/** Opens the bill as a guest who joined with a name. */
async function openAsGuest(page, bill, name = 'Gina') {
  const { token } = await ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: name }))
  await page.goto(`/bills/${bill.id}#guest=${token}`)
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  return token
}

const dialog = (page) => page.getByRole('dialog').first()
const submit = (page) => dialog(page).getByRole('button', { name: 'Add Expense', exact: true }).click()
const savedExpenses = (bill) => ok(admin.from('expenses').select('*, expense_splits(*)').eq('bill_id', bill.id).order('created_at'))
/** The saved split in centavos, by person. */
const cents = (expense) => Object.fromEntries(expense.expense_splits.map((s) => [s.user_id, Math.round(s.amount * 100)]))

test.describe('split maths', () => {
  test('equal: leftover centavos go to the first people, one each', () => {
    expect(distributeEqually(100, ['a', 'b', 'c'])).toEqual({ a: '33.34', b: '33.33', c: '33.33' })
    expect(distributeEqually(200, ['a', 'b', 'c'])).toEqual({ a: '66.67', b: '66.67', c: '66.66' })
    expect(distributeEqually(0.01, ['a', 'b', 'c'])).toEqual({ a: '0.01', b: '0.00', c: '0.00' })
    expect(distributeEqually('', ['a'])).toEqual({})
    expect(distributeEqually(10, [])).toEqual({})
  })

  test('by item: service charge, tip and discount follow what each person ordered', () => {
    const items = [{ amount: 30000, people: ['a'] }, { amount: 10000, people: ['a', 'b'] }]
    expect(splitByItem({ items }, ['a', 'b', 'c']))
      .toEqual({ subtotal: 40000, service: 0, total: 40000, shares: { a: 35000, b: 5000 } })
    expect(splitByItem({ items, servicePct: 10, tip: 4000 }, ['a', 'b']))
      .toEqual({ subtotal: 40000, service: 4000, total: 48000, shares: { a: 42000, b: 6000 } })
    expect(splitByItem({ items, discount: 8000 }, ['a', 'b']).shares).toEqual({ a: 28000, b: 4000 })
  })

  test('by item: rounding does not pile up on one person', () => {
    const items = Array.from({ length: 3 }, () => ({ amount: 10000, people: ['a', 'b', 'c'] }))
    expect(splitByItem({ items }, ['a', 'b', 'c']).shares).toEqual({ a: 10000, b: 10000, c: 10000 })
  })

  test('by item: nothing ordered, or a discount larger than the total', () => {
    expect(splitByItem({ items: [], tip: 500 }, ['a']).shares).toEqual({})
    const { total, shares } = splitByItem({ items: [{ amount: 100, people: ['a'] }], discount: 500 }, ['a'])
    expect(total).toBe(-400)
    expect(shares).toEqual({ a: 0 })
  })

  test('always adds up exactly, and nobody is off by a whole centavo', () => {
    let seed = 7
    const random = (n) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 5000; i++) {
      const weights = Array.from({ length: 1 + random(15) }, () => random(5000) / (1 + random(7)))
      weights[0] += 1
      const total = random(i % 2 ? 100 : 999_999_999)
      const shares = shareOut(total, weights)
      const fair = shares.every((s, j) => Math.abs(s - (total * weights[j]) / sum(weights)) < 1.001
        && (weights[j] > 0 || s === 0))
      // One expect per round: thousands of them are slow.
      expect({ total: sum(shares), fair }, JSON.stringify({ total, weights })).toEqual({ total, fair: true })
    }
  })
})

test('leave someone out of an equal split; editing does not add people who joined later', async ({ page }) => {
  const { ana, rest: [ben, cat, dan], bill } = await openBill(page)
  await addExpense(page, { name: 'Pizza', amount: 1000, paidBy: ana.name })
  await expect(dialog(page).getByText('₱250.00 each, 4 people')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Cat User' }).click()
  await expect(dialog(page).getByText('₱333.34 or ₱333.33 each, 3 people')).toBeVisible()
  await submit(page)
  await expect(page.getByText('Expense added')).toBeVisible()
  let [pizza] = await savedExpenses(bill)
  expect(sum(Object.values(cents(pizza)))).toBe(100000)
  expect(Object.keys(cents(pizza)).sort()).toEqual([ana.id, ben.id, dan.id].sort())

  const eve = await createUser('Eve')
  await ok(admin.from('bill_members').insert({ bill_id: bill.id, user_id: eve.id, role: 'member', member_type: 'registered' }))
  await page.reload()
  await page.getByRole('button', { name: 'Pizza' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  for (const [name, on] of [['Ana', true], ['Ben', true], ['Cat', false], ['Dan', true], ['Eve', false]]) {
    await expect(dialog(page).getByRole('button', { name: `${name} User` })).toHaveAttribute('aria-pressed', String(on))
  }
  await dialog(page).getByLabel('Amount').fill('90')
  await dialog(page).getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByText('Expense updated')).toBeVisible()
  ;[pizza] = await savedExpenses(bill)
  expect(cents(pizza)).toEqual({ [ana.id]: 3000, [ben.id]: 3000, [dan.id]: 3000 })
  expect(cat.id in cents(pizza)).toBe(false)
})

test('All and None pick everyone or no one, and no one is refused', async ({ page }) => {
  const { ana } = await openBill(page)
  await addExpense(page, { name: 'Pizza', amount: 100, paidBy: ana.name })
  await dialog(page).getByRole('button', { name: 'None', exact: true }).click()
  await submit(page)
  await expect(page.getByText('Choose at least one person to split with')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'All', exact: true }).click()
  await expect(dialog(page).getByText('₱25.00 each, 4 people')).toBeVisible()
})

test('a custom split works for two people and is restored when editing', async ({ page }) => {
  const { ana, rest: [ben], bill } = await openBill(page, ['Ben'])
  await addExpense(page, { name: 'Taxi', amount: 100, paidBy: ana.name })
  await dialog(page).getByRole('button', { name: 'Custom split' }).click()
  await dialog(page).getByLabel('Amount for Ana User').fill('30.5')
  await expect(dialog(page).getByText('₱19.50 remaining')).toBeVisible()
  await dialog(page).getByLabel('Amount for Ben User').fill('69.5')
  await submit(page)
  await expect(page.getByText('Expense added')).toBeVisible()
  expect(cents((await savedExpenses(bill))[0])).toEqual({ [ana.id]: 3050, [ben.id]: 6950 })
  await page.getByRole('button', { name: 'Taxi' }).click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(dialog(page).getByLabel('Amount for Ben User')).toHaveValue('69.5')
})

test('save and add another keeps the payer, date, category and people', async ({ page }) => {
  const { ana, rest: [ben, cat, dan], bill } = await openBill(page)
  await addExpense(page, { name: 'First', amount: 90, paidBy: ben.name })
  await dialog(page).getByLabel('Category').selectOption('food')
  await dialog(page).getByLabel('Date').fill('2026-01-15')
  await dialog(page).getByRole('button', { name: 'Dan User' }).click()
  await dialog(page).getByRole('button', { name: 'Add note' }).click()
  await dialog(page).getByLabel('Notes').fill('only for the first')
  await dialog(page).getByRole('button', { name: 'Save and add another' }).click()
  await expect(page.getByText('Expense added')).toBeVisible()
  await expect(dialog(page).getByLabel('Expense name')).toHaveValue('')
  await expect(dialog(page).getByLabel('Expense name')).toBeFocused()
  await expect(dialog(page).getByLabel('Amount')).toHaveValue('')

  await page.keyboard.type('Second')
  await dialog(page).getByLabel('Amount').fill('30')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const [, second] = await savedExpenses(bill)
  expect(second).toMatchObject({ name: 'Second', paid_by: ben.id, category: 'food', expense_date: '2026-01-15', notes: '' })
  expect(cents(second)).toEqual({ [ana.id]: 1000, [ben.id]: 1000, [cat.id]: 1000 })
  expect(dan.id in cents(second)).toBe(false)
})

test('closing the pop-up by accident keeps what was typed until it is saved', async ({ page }) => {
  await openBill(page)
  const open = () => page.getByRole('button', { name: 'Add Expense' }).click()
  await open()
  await dialog(page).getByLabel('Expense name').fill('Long name')
  await dialog(page).getByLabel('Amount').fill('75')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /^Members/ }).click()
  await open()
  await expect(dialog(page).getByLabel('Expense name')).toHaveValue('Long name')
  await expect(dialog(page).getByLabel('Amount')).toHaveValue('75')
  await submit(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await open()
  await expect(dialog(page).getByLabel('Expense name')).toHaveValue('')
})

test('split by item with service charge, tip and discount, then edit it', async ({ page }) => {
  const { ana, rest: [ben], bill } = await openBill(page, ['Ben'])
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await dialog(page).getByLabel('Expense name').fill('Dinner')
  await dialog(page).getByRole('button', { name: 'By item' }).click()
  await submit(page)
  await expect(page.getByText('Add at least one item with a price')).toBeVisible()

  await dialog(page).getByLabel('Item 1 name').fill('Steak')
  await dialog(page).getByLabel('Item 1 price').fill('300')
  await dialog(page).getByRole('group', { name: 'Who shared Steak?' }).getByRole('button', { name: 'Ben User' }).click()
  await dialog(page).getByLabel('Item 1 price').press('Enter')
  await expect(dialog(page).getByLabel('Item 2 name')).toBeFocused()
  await page.keyboard.type('Rice')
  await submit(page)
  await expect(page.getByText('Enter a price for Rice')).toBeVisible()
  await dialog(page).getByLabel('Item 2 price').fill('100')
  await dialog(page).getByLabel('Service (%)').fill('10')
  await dialog(page).getByLabel('Tip, fees (₱)').fill('60')
  await dialog(page).getByLabel('Discount (₱)').fill('20')
  await expect(dialog(page).getByTestId('items-total')).toHaveText('₱480.00')
  const totals = dialog(page).getByRole('list', { name: "Each person's total" })
  await expect(totals.getByRole('listitem')).toHaveText(['Ana User₱420.00', 'Ben User₱60.00'])
  await submit(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  let [dinner] = await savedExpenses(bill)
  expect(dinner).toMatchObject({ split_type: 'items', amount: 480 })
  expect(cents(dinner)).toEqual({ [ana.id]: 42000, [ben.id]: 6000 })
  expect(dinner.details).toEqual({
    items: [{ name: 'Steak', amount: 300, people: [ana.id] }, { name: 'Rice', amount: 100, people: [ana.id, ben.id] }],
    service_pct: 10, tip: 60, discount: 20,
  })

  // Someone who joins later is not put into items that were shared by "everyone".
  const eve = await createUser('Eve')
  await ok(admin.from('bill_members').insert({ bill_id: bill.id, user_id: eve.id, role: 'member', member_type: 'registered' }))
  await page.reload()
  await page.getByRole('button', { name: 'Dinner' }).click()
  const list = dialog(page).getByRole('list', { name: 'Items' })
  await expect(list.getByRole('listitem')).toHaveText(
    ['SteakAna User₱300.00', 'RiceAna User, Ben User₱100.00', 'Service charge (10%)₱40.00', 'Tip and fees₱60.00', 'Discount-₱20.00'])
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(dialog(page).getByLabel('Item 1 name')).toHaveValue('Steak')
  await expect(dialog(page).getByLabel('Service (%)')).toHaveValue('10')
  await expect(dialog(page).getByTestId('items-total')).toHaveText('₱480.00')
  await dialog(page).getByRole('button', { name: 'Remove Steak' }).click()
  await dialog(page).getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByText('Expense updated')).toBeVisible()
  ;[dinner] = await savedExpenses(bill)
  expect(dinner.amount).toBe(150)
  expect(cents(dinner)).toEqual({ [ana.id]: 7500, [ben.id]: 7500 })
})

test('details saved in a strange shape do not break the bill', async ({ page }) => {
  const { ana, bill } = await openBill(page)
  await ok(admin.from('expenses').insert(['"x"', '{"items":[null,{"people":{"a":1}}],"tip":"abc"}'].map((details, i) => (
    { bill_id: bill.id, name: `Odd ${i}`, amount: 5, paid_by: ana.id, split_type: 'items', details: JSON.parse(details) }))))
  await page.reload()
  for (const name of ['Odd 0', 'Odd 1']) {
    await page.getByRole('button', { name }).click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(dialog(page).getByLabel('Item 1 name')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

test('a guest adds, edits and deletes their own expense, and nobody else’s', async ({ page }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  await ok(admin.from('expenses').insert({ bill_id: bill.id, name: 'Host lunch', amount: 20, paid_by: host.id, created_by: host.id }))
  const token = await openAsGuest(page, bill)
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await expect(dialog(page).getByLabel('Paid by').locator('option:checked')).toHaveText('Gina (guest)')
  await dialog(page).getByLabel('Expense name').fill('Snacks')
  await dialog(page).getByLabel('Amount').fill('80')
  await dialog(page).getByLabel('Paid by').selectOption({ label: host.name })
  await submit(page)
  await page.getByRole('button', { name: 'Snacks' }).click()
  await expect(dialog(page).getByText('Added by Gina')).toBeVisible()
  await expect(dialog(page).getByText('₱40.00')).toHaveCount(2)
  await page.getByRole('button', { name: 'Edit' }).click()
  await dialog(page).getByLabel('Amount').fill('100')
  await dialog(page).getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByText('Expense updated')).toBeVisible()

  await page.getByRole('button', { name: 'Host lunch' }).click()
  await expect(page.getByText('Expense Details')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const [lunch] = await savedExpenses(bill)
  expect((await publicClient().rpc('delete_expense', { p_id: lunch.id, p_token: token })).error?.code).toBe('P0001')

  await page.getByRole('button', { name: 'Snacks' }).click()
  await page.getByRole('button', { name: 'Delete expense' }).click()
  await page.getByRole('button', { name: 'Yes, Delete' }).click()
  await expect(page.getByText('Expense deleted')).toBeVisible()
  expect((await savedExpenses(bill)).map((e) => e.name)).toEqual(['Host lunch'])
})

test('an archived bill shows expenses without ways to change them', async ({ page }) => {
  const { ana, bill } = await openBill(page)
  await ok(admin.from('expenses').insert({ bill_id: bill.id, name: 'Lunch', amount: 20, paid_by: ana.id, created_by: ana.id }))
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  await page.reload()
  await page.getByRole('button', { name: 'Lunch' }).click()
  await expect(page.getByText('Expense Details')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Delete expense' })).toHaveCount(0)
})

test('messages from the database are shown, and a failed save keeps the form', async ({ page }) => {
  const { ana, bill } = await openBill(page)
  await addExpense(page, { name: 'Late', amount: 20, paidBy: ana.name })
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  await submit(page)
  await expect(page.getByText('This bill is archived')).toBeVisible()
  await expect(dialog(page).getByLabel('Expense name')).toHaveValue('Late')
  await page.route('**/rpc/save_expense', (route) => route.abort())
  await submit(page)
  await expect(page.getByText("Couldn't add the expense. Check your internet and try again.")).toBeVisible()
  expect(await savedExpenses(bill)).toEqual([])
})

test('a receipt photo is saved, seen large by another member, and removed', async ({ page }) => {
  const { ana, rest: [ben], bill } = await openBill(page, ['Ben'])
  await addExpense(page, { name: 'Groceries', amount: 20, paidBy: ana.name })
  await dialog(page).getByLabel('Receipt photo').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
  await expect(page.getByText(/isn't a picture we can read/)).toBeVisible()
  await dialog(page).getByLabel('Receipt photo').setInputFiles(PHOTO)
  await expect(dialog(page).getByAltText('Receipt')).toBeVisible()
  await submit(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const [expense] = await savedExpenses(bill)
  const client = await signedInClient(ben)
  expect(await ok(client.rpc('get_receipt', { p_expense: expense.id }))).toMatch(/^data:image\/jpeg;base64,/)

  await page.getByRole('button', { name: 'Groceries' }).click()
  await dialog(page).getByRole('button', { name: 'See the receipt large' }).click()
  await expect(page.getByRole('dialog', { name: 'Receipt' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Receipt' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit' }).click()
  await dialog(page).getByRole('button', { name: 'Remove photo' }).click()
  await dialog(page).getByRole('button', { name: 'Save Changes' }).click()
  await expect(page.getByText('Expense updated')).toBeVisible()
  expect(await ok(client.rpc('get_receipt', { p_expense: expense.id }))).toBeNull()
})

test('when only the photo fails, trying again does not add the expense twice', async ({ page }) => {
  const { ana, bill } = await openBill(page)
  await addExpense(page, { name: 'Groceries', amount: 20, paidBy: ana.name })
  await dialog(page).getByLabel('Receipt photo').setInputFiles(PHOTO)
  await expect(dialog(page).getByAltText('Receipt')).toBeVisible()
  await page.route('**/rpc/set_receipt', (route) => route.abort())
  await submit(page)
  await expect(page.getByText('The expense is saved, but the photo is not.')).toBeVisible()
  await page.unroute('**/rpc/set_receipt')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Photo saved')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const expenses = await savedExpenses(bill)
  expect(expenses).toHaveLength(1)
  const client = await signedInClient(ana)
  expect(await ok(client.rpc('get_receipt', { p_expense: expenses[0].id }))).toMatch(/^data:image/)
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await expect(dialog(page).getByLabel('Expense name')).toHaveValue('')
})

test('fifteen people fit a small phone, with no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const { bill } = await openBill(page, [])
  const guests = await ok(admin.from('guests').insert(Array.from({ length: 14 }, (_, i) => (
    { first_name: `Maria${i}`, last_name: `Delos Santos ${uid()}` }))).select('id'))
  await ok(admin.from('bill_members').insert(
    guests.map((g) => ({ bill_id: bill.id, guest_id: g.id, role: 'member', member_type: 'guest' }))))
  await page.reload()
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await dialog(page).getByLabel('Receipt photo').setInputFiles(PHOTO)
  await expect(dialog(page).getByAltText('Receipt')).toBeVisible()
  for (const type of ['Equally', 'Custom split', 'By item']) {
    await dialog(page).getByRole('button', { name: type }).click()
    expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth), type).toBe(0)
    const small = await dialog(page).locator('button, input:not([type=file]), select').evaluateAll((els) => els
      .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5).map((el) => el.outerHTML.slice(0, 120)))
    expect(small, `${type}: tap targets under 44px`).toEqual([])
  }
  await expect(dialog(page).getByText('Shared by everyone')).toBeVisible()
})
