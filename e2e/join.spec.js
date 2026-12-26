import { test, expect, admin, ok, createUser, createBill, login, uid, PASSWORD } from './helpers'

async function enterCode(page, code) {
  await page.goto('/join')
  await page.getByPlaceholder('Enter invite code').fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
}

async function joinAsGuest(page, code, email = `${uid()}@example.com`) {
  await enterCode(page, code)
  await page.getByPlaceholder('Enter your email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByPlaceholder('First Name').fill('Gina')
  await page.getByPlaceholder('Last Name').fill('Guest')
  await page.getByRole('button', { name: 'Join Bill' }).click()
}

test('guest joins with a code and views the bill read-only', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  await joinAsGuest(page, bill.code)
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add Expense' })).toHaveCount(0)
})

test('wrong code and archived bill are refused', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  await enterCode(page, 'ZZZZZZZZ')
  await expect(page.getByText('Invalid invite code')).toBeVisible()
  await enterCode(page, bill.code)
  await expect(page.getByText('This bill is no longer active')).toBeVisible()
})

test('a registered email is told to sign in', async ({ page }) => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('Reg')])
  const bill = await createBill(host)
  await enterCode(page, bill.code)
  await page.getByPlaceholder('Enter your email').fill(user.email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Account Found')).toBeVisible()
})

test('a signed-in user can join a bill with its code', async ({ page }) => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('Reg')])
  const bill = await createBill(host)
  await login(page, user)
  await enterCode(page, bill.code)
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
})

test('guests joining by code respect the 3-member limit', async ({ page }) => {
  const [host, a, b] = await Promise.all([createUser('Host'), createUser('A'), createUser('B')])
  const bill = await createBill(host, [a, b])
  await joinAsGuest(page, bill.code)
  await expect(page.getByText('This bill is full')).toBeVisible()
  const members = await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id))
  expect(members).toHaveLength(3)
})

test('a guest of one bill cannot open another bill', async ({ page }) => {
  const host = await createUser('Host')
  const [mine, other] = await Promise.all([createBill(host), createBill(host)])
  await joinAsGuest(page, mine.code)
  await expect(page.getByRole('heading', { name: mine.name })).toBeVisible()
  await page.goto(`/bills/${other.id}`)
  await expect(page).toHaveURL(/\/join/)
  await page.goto(`/bills/${mine.id}`)
  await expect(page.getByRole('heading', { name: mine.name })).toBeVisible()
})

test('bill page redirects to login with no session', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  await page.goto(`/bills/${bill.id}`)
  await expect(page).toHaveURL(/\/login/)
})

test('a registered user signs in from the invite and lands back on it', async ({ page }) => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('Reg')])
  const bill = await createBill(host)
  await enterCode(page, bill.code)
  await page.getByPlaceholder('Enter your email').fill(user.email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('link', { name: 'Go to Sign In' }).click()
  await page.getByPlaceholder('Email or username').fill(user.email)
  await page.getByPlaceholder('Password').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await expect(page.getByPlaceholder('Enter invite code')).toHaveValue(bill.code)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
})

test('a returning guest is recognised without being added twice', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  const email = `${uid()}@example.com`
  await joinAsGuest(page, bill.code, email)
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  await page.evaluate(() => localStorage.clear())
  await enterCode(page, bill.code)
  await page.getByPlaceholder('Enter your email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
})
