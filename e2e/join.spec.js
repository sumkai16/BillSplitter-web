import { test, expect, admin, ok, createUser, createBill, login, publicClient, signedInClient, uid, PASSWORD } from './helpers'

async function enterCode(page, code) {
  await page.goto('/join')
  await page.getByPlaceholder('Enter invite code').fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
}

const joinButton = (page) => page.getByRole('button', { name: 'Join', exact: true })

async function joinByName(page, bill, name = 'Gina Guest') {
  await page.goto(`/join?code=${bill.code}`)
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await page.getByLabel('Your name').fill(name)
  await joinButton(page).click()
}

const guestNames = async (bill) =>
  (await ok(admin.from('bill_members').select('guests(first_name, last_name)').eq('bill_id', bill.id).eq('member_type', 'guest')))
    .map(({ guests: g }) => `${g.first_name}|${g.last_name}`).sort()

test('a guest joins from the link with only a name', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  await joinByName(page, bill, 'Gina')
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await page.getByRole('button', { name: 'Members (2)' }).click()
  await expect(page.getByText('Gina', { exact: true })).toBeVisible()
  await expect(page.getByText(/null/)).toHaveCount(0)
  expect(await guestNames(bill)).toEqual(['Gina|'])
})

test('without a link the code is asked for first', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  await enterCode(page, bill.code.toLowerCase())
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await expect(page.getByLabel('Your name')).toBeVisible()
})

test('wrong code and archived bill are refused, and the code can be corrected', async ({ page }) => {
  const host = await createUser('Host')
  const [bill, open] = await Promise.all([createBill(host), createBill(host)])
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', bill.id))
  await enterCode(page, 'ZZZZZZZZ')
  await expect(page.getByText('Invalid invite code')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Invalid invite code')).toBeVisible()
  await page.getByPlaceholder('Enter invite code').fill(bill.code)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('This bill is no longer active')).toBeVisible()
  await page.getByPlaceholder('Enter invite code').fill(open.code)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: open.name })).toBeVisible()
})

test('a guest the host added picks their name, and it cannot be taken twice', async ({ page, browser }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  const client = await signedInClient(host)
  await ok(client.rpc('add_guest', { p_bill: bill.id, p_first_name: 'Ben' }))
  await ok(client.rpc('add_guest', { p_bill: bill.id, p_first_name: 'Cat', p_last_name: 'Cruz' }))

  const slow = await (await browser.newContext()).newPage()
  await slow.goto(`/join?code=${bill.code}`)
  await expect(slow.getByRole('button', { name: "I'm Ben", exact: true })).toBeVisible()

  await page.goto(`/join?code=${bill.code}`)
  await expect(page.getByText('Are you one of these?')).toBeVisible()
  await expect(page.getByRole('button', { name: "I'm Cat Cruz" })).toBeVisible()
  await page.getByRole('button', { name: "I'm Ben", exact: true }).click()
  await expect(page.getByRole('button', { name: 'Members (3)' })).toBeVisible()

  await slow.getByRole('button', { name: "I'm Ben", exact: true }).click()
  await expect(slow.getByText('That name was already taken')).toBeVisible()
  await expect(slow.getByRole('button', { name: "I'm Ben", exact: true })).toHaveCount(0)
  await slow.getByLabel('Your name').fill('ben')
  await joinButton(slow).click()
  await expect(slow.getByText('Someone with that name is already on this bill')).toBeVisible()
  expect(await guestNames(bill)).toEqual(['Ben|', 'Cat|Cruz'])
  await slow.context().close()
})

test('someone already on the bill goes straight in from the link', async ({ page }) => {
  const [host, member] = await Promise.all([createUser('Host'), createUser('Member')])
  const bill = await createBill(host, [member])
  await joinByName(page, bill)
  await expect(page.getByRole('button', { name: 'Members (3)' })).toBeVisible()
  await page.goto(`/join?code=${bill.code}`)
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))

  await page.evaluate(() => localStorage.clear())
  await login(page, member)
  await page.goto(`/join?code=${bill.code}`)
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  expect(await guestNames(bill)).toHaveLength(1)
})

test('a signed-in user joins with one button', async ({ page }) => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('Reg')])
  const bill = await createBill(host)
  await login(page, user)
  await page.goto(`/join?code=${bill.code}`)
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
  await expect(page.getByLabel('Your name')).toHaveCount(0)
  await joinButton(page).click()
  await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
})

test('guests joining by code respect the 15-member limit', async ({ page }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  const client = await signedInClient(host)
  for (let i = 1; i < 15; i++) await ok(client.rpc('add_guest', { p_bill: bill.id, p_first_name: `Friend ${i}` }))
  await joinByName(page, bill)
  await expect(page.getByText('This bill is full')).toBeVisible()
  const members = await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id))
  expect(members).toHaveLength(15)
})

test('a guest can be on two bills, but cannot open one they did not join', async ({ page }) => {
  const host = await createUser('Host')
  const [mine, second, other] = await Promise.all([createBill(host), createBill(host), createBill(host)])
  for (const bill of [mine, second]) {
    await joinByName(page, bill)
    await expect(page).toHaveURL(new RegExp(`/bills/${bill.id}`))
  }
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

test('a registered email is told to sign in, and lands back on the invite', async ({ page }) => {
  const [host, user] = await Promise.all([createUser('Host'), createUser('Reg')])
  const bill = await createBill(host)
  await page.goto(`/join?code=${bill.code}`)
  await page.getByRole('button', { name: 'Joined before with an email?' }).click()
  await page.getByPlaceholder('Enter your email').fill(user.email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('link', { name: 'Sign in to join' }).click()
  await page.getByLabel('Email or username').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL(`/join?code=${bill.code}`)
  await joinButton(page).click()
  await expect(page.getByRole('heading', { name: bill.name })).toBeVisible()
})

test('a returning guest gets back in with their email, without being added twice', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  const email = `${uid()}@example.com`
  await ok(publicClient().rpc('join_as_guest', { p_code: bill.code, p_email: email, p_first_name: 'Gina', p_last_name: 'Guest' }))
  await page.goto(`/join?code=${bill.code}`)
  await page.getByRole('button', { name: 'Joined before with an email?' }).click()
  await page.getByPlaceholder('Enter your email').fill(`${uid()}@example.com`)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText("That email isn't on this bill")).toBeVisible()
  await page.getByPlaceholder('Enter your email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
})

test('a guest opens the bill on another phone with their private link', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const bill = await createBill(await createUser('Host'))
  await joinByName(page, bill)
  await page.getByRole('button', { name: 'Copy my private link' }).click()
  await expect(page.getByText('Private link copied')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const phone = await (await browser.newContext()).newPage()
  await phone.goto(link)
  await expect(phone.getByRole('heading', { name: bill.name })).toBeVisible()
  expect(phone.url()).not.toContain('guest=')
  await expect(phone.getByRole('button', { name: 'Members (2)' })).toBeVisible()
  await phone.context().close()
})
