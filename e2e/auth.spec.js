import { test, expect, createUser, login, emailLink, uid, PASSWORD } from './helpers'

async function fillRegister(page, v) {
  await page.goto('/register')
  await page.locator('[name=firstName]').fill('Juan')
  await page.locator('[name=lastName]').fill('Cruz')
  await page.locator('[name=nickname]').fill('JC')
  await page.locator('[name=username]').fill(v.username)
  await page.locator('[name=email]').fill(v.email)
  await page.locator('[name=password]').fill(v.password ?? PASSWORD)
  await page.locator('[name=confirmPassword]').fill(v.confirm ?? v.password ?? PASSWORD)
  await page.locator('button[type=submit]').click()
}

test('register, confirm by email, then log in', async ({ page }) => {
  const id = uid()
  const email = `${id}@example.com`
  await fillRegister(page, { email, username: id })
  await expect(page.getByText('Check your email')).toBeVisible()

  await page.goto(await emailLink(email))
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByText('Juan').first()).toBeVisible()
})

test('unconfirmed account cannot log in', async ({ page }) => {
  const id = uid()
  await fillRegister(page, { email: `${id}@example.com`, username: id })
  await expect(page.getByText('Check your email')).toBeVisible()
  await page.goto('/login')
  await page.getByPlaceholder('Email address').fill(`${id}@example.com`)
  await page.getByPlaceholder('Password').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Incorrect email or password')).toBeVisible()
})

test('register validates password strength and confirmation', async ({ page }) => {
  await fillRegister(page, { email: `${uid()}@example.com`, username: uid(), password: 'weak' })
  await expect(page.getByText('Password must be 8-16 characters')).toBeVisible()
  await fillRegister(page, { email: `${uid()}@example.com`, username: uid(), confirm: 'Different1!' })
  await expect(page.getByText('Passwords do not match')).toBeVisible()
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
  await page.getByPlaceholder('Email address').fill(user.email)
  await page.getByPlaceholder('Password').fill('Wrong123!')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Incorrect email or password')).toBeVisible()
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
  await page.getByPlaceholder('Email address').fill(user.email)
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
