import { test, expect, admin, ok, createUser, createBill, login, emailLink, uid, PASSWORD } from './helpers'

async function fillRegister(page, v) {
  await page.goto(v.path ?? '/register')
  await page.locator('[name=name]').fill(v.name ?? 'Juan Cruz')
  await page.locator('[name=username]').fill(v.username)
  await page.locator('[name=email]').fill(v.email)
  await page.locator('[name=password]').fill(v.password ?? PASSWORD)
  await page.locator('button[type=submit]').click()
}

test('register opens the dashboard right away, and the password works later', async ({ page }) => {
  const id = uid()
  const email = `${id}@example.com`
  await fillRegister(page, { email, username: id })
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('heading', { name: 'Hi, Juan' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).not.toHaveURL(/\/dashboard/)
  await login(page, { email })
})

test('register asks to check email when confirmation is switched on', async ({ page }) => {
  const id = uid()
  // Supabase answers with a user but no session in that case.
  await page.route('**/auth/v1/signup*', (route) => route.fulfill({
    json: { id: crypto.randomUUID(), email: `${id}@example.com`, identities: [{ id }] },
  }))
  await fillRegister(page, { email: `${id}@example.com`, username: id })
  await expect(page.getByText('Check your email')).toBeVisible()
})

test('register lists every password rule and ticks them off', async ({ page }) => {
  await page.goto('/register')
  const rules = page.getByRole('list', { name: 'Password requirements' }).getByRole('listitem')
  await expect(rules).toHaveCount(3)
  for (const [password, done] of [['', 0], ['abc', 1], ['abcdefgh', 2], ['abcdefg1', 3]]) {
    await page.locator('[name=password]').fill(password)
    await expect(rules.filter({ hasText: '(done)' })).toHaveCount(done)
  }
})

test('register rejects weak and too long passwords, and a bad email', async ({ page }) => {
  const details = () => ({ email: `${uid()}@example.com`, username: uid() })
  await fillRegister(page, { ...details(), password: 'weak' })
  await expect(page.getByText('Password is missing something from the list')).toBeVisible()
  await fillRegister(page, { ...details(), password: 'a1'.repeat(40) })
  await expect(page.getByText('Password is too long')).toBeVisible()
  await fillRegister(page, { username: uid(), email: 'not-an-email' })
  await expect(page.getByText('Enter a valid email, like name@example.com')).toBeVisible()
})

test('a password with only letters and a number is accepted', async ({ page }) => {
  const id = uid()
  await fillRegister(page, { email: `${id}@example.com`, username: id, password: 'splitify1' })
  await expect(page).toHaveURL(/\/dashboard/)
})

test('register needs only one name, and the password can be shown', async ({ page }) => {
  const id = uid()
  await page.goto('/register')
  await expect(page.locator('form input')).toHaveCount(4)
  await page.getByLabel('Password', { exact: true }).fill('splitify1')
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password')

  await fillRegister(page, { name: ' ', email: `${id}@example.com`, username: id })
  await expect(page.getByText('Enter your name')).toBeVisible()
  await fillRegister(page, { name: 'Madonna', email: `${id}@example.com`, username: id })
  await expect(page.getByRole('heading', { name: 'Hi, Madonna' })).toBeVisible()
  const profile = await ok(admin.from('profiles').select('first_name, last_name, nickname').eq('username', id).single())
  expect(profile).toEqual({ first_name: 'Madonna', last_name: '', nickname: 'Madonna' })
})

test('an invite survives moving between join, login and register, and signing up', async ({ page }) => {
  const id = uid()
  const bill = await createBill(await createUser('Host'))
  await page.goto(`/join?code=${bill.code}`)
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(`/login?join=${bill.code}`)
  await page.getByRole('link', { name: 'Register' }).last().click()
  await expect(page).toHaveURL(`/register?join=${bill.code}`)
  await page.getByRole('link', { name: 'Join without an account' }).click()
  await expect(page).toHaveURL(`/join?code=${bill.code}`)

  await fillRegister(page, { path: `/register?join=${bill.code}`, email: `${id}@example.com`, username: id })
  await expect(page).toHaveURL(`/join?code=${bill.code}`)
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
})

test('register rejects an email or username already in use', async ({ page }) => {
  const user = await createUser()
  await fillRegister(page, { email: user.email, username: uid() })
  await expect(page.getByText('This email is already registered. Please log in.')).toBeVisible()
  await fillRegister(page, { email: `${uid()}@example.com`, username: user.username })
  await expect(page.getByText('This username is already taken')).toBeVisible()
})

test('wrong password shows an error', async ({ page }) => {
  const user = await createUser()
  await page.goto('/login')
  await page.getByPlaceholder('Email or username').fill(user.email)
  await page.getByPlaceholder('Password').fill('Wrong123!')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Incorrect email, username or password')).toBeVisible()
})

test('session survives a reload and sign out ends it', async ({ page }) => {
  await login(page, await createUser())
  await page.reload()
  await expect(page).toHaveURL(/\/dashboard/)
  await page.getByRole('button', { name: 'Sign out' }).first().click()
  await expect(page).toHaveURL(/\/login/)
})

for (const path of ['/dashboard', '/archive', '/profile']) {
  test(`${path} redirects to login when signed out`, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
  })
}

test('forgot password: reset by email, then log in with the new password', async ({ page }) => {
  const user = await createUser()
  await page.goto('/forgot-password')
  await page.getByPlaceholder('Email address').fill(user.email)
  await page.locator('button[type=submit]').click()
  await page.goto(await emailLink(user.email))
  await expect(page).toHaveURL(/\/reset-password/)
  await page.getByPlaceholder('New password', { exact: true }).fill('NewPassw0rd!')
  await page.getByPlaceholder('Confirm new password').fill('NewPassw0rd!')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Password updated successfully!')).toBeVisible()

  await page.evaluate(() => localStorage.clear())
  await page.goto('/login')
  await page.getByPlaceholder('Email or username').fill(user.email)
  await page.getByPlaceholder('Password').fill('NewPassw0rd!')
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL(/\/dashboard/)
})

test('forgot password accepts the email in any letter case', async ({ page }) => {
  const user = await createUser()
  await page.goto('/forgot-password')
  await page.getByPlaceholder('Email address').fill(user.email.toUpperCase())
  await page.locator('button[type=submit]').click()
  await expect(page.getByPlaceholder('Email address')).toBeHidden()
})

test('profile name can be edited', async ({ page }) => {
  await login(page, await createUser('Before'))
  await page.goto('/profile')
  const first = page.locator('input').first()
  await expect(first).toHaveValue('Before')
  await first.fill('After')
  await page.getByRole('button', { name: /save/i }).click()
  await expect(page.getByText('Profile updated')).toBeVisible()
  await page.reload()
  await expect(first).toHaveValue('After')
})

test('one login field takes a username, @username or email', async ({ page }) => {
  const user = await createUser('Mia')
  for (const typed of [user.username, `@${user.username.toUpperCase()}`, ` ${user.email} `, `@${user.email}`]) {
    await login(page, { email: typed })
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).not.toHaveURL(/\/dashboard/)
  }
  await page.goto('/login')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Enter your email or username')).toBeVisible()
  await expect(page.getByText('Enter your password')).toBeVisible()
  for (const typed of [user.username, 'nobody-here']) {
    await page.getByPlaceholder('Email or username').fill(typed)
    await page.getByPlaceholder('Password').fill('Wrong123')
    await page.locator('button[type=submit]').click()
    await expect(page.getByText('Incorrect email, username or password').first()).toBeVisible()
  }
})
