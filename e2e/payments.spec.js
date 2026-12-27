import { test, expect, admin, ok, createUser, createBill, publicClient, login } from './helpers'

const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const setPay = (user, details) => ok(admin.from('profiles').update(details).eq('id', user.id))

async function addDebt(bill, payerId, debts) {
  const amount = Object.values(debts).reduce((a, b) => a + b, 0)
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: 'Villa', amount, paid_by: payerId, created_by: bill.host_id }).select().single())
  await ok(admin.from('expense_splits').insert(
    Object.entries(debts).map(([user_id, owed]) => ({ expense_id: expense.id, user_id, amount: owed }))))
}

async function openBalances(page, bill) {
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: 'Balances', exact: true }).click()
}

const copied = (page) => page.evaluate(() => navigator.clipboard.readText())

test.beforeEach(({ context }) => context.grantPermissions(['clipboard-read', 'clipboard-write']))

test('payment details are saved in the profile, and can be replaced and removed', async ({ page }) => {
  const user = await createUser('Ana')
  await login(page, user)
  await page.goto('/profile')
  const save = page.getByRole('button', { name: 'Update payment details' })
  await expect(save).toBeDisabled()

  await page.getByLabel('GCash number').fill('call me')
  await save.click()
  await expect(page.getByText('Numbers can only have digits')).toBeVisible()

  await page.getByLabel('GCash number').fill('0917 123 4567')
  await page.getByLabel('Maya number').fill('+63 (918) 765-4321')
  const picker = page.getByLabel('Add QR code')
  await picker.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(page.getByText("isn't a picture we can read")).toBeVisible()
  await picker.setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: Buffer.from(QR.split(',')[1], 'base64') })
  await expect(page.getByAltText('Your payment QR code')).toBeVisible()
  await save.click()
  await expect(page.getByText('Payment details saved')).toBeVisible()

  await page.reload()
  await expect(page.getByLabel('GCash number')).toHaveValue('0917 123 4567')
  await expect(page.getByLabel('Maya number')).toHaveValue('+63 (918) 765-4321')
  await expect(page.getByLabel('Replace QR code')).toBeAttached()

  // The rest of the profile saves on its own, and the last name may be empty.
  await page.getByLabel('Last Name').fill('')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Profile updated')).toBeVisible()
  const read = () => ok(admin.from('profiles').select('last_name, gcash, maya, pay_qr').eq('id', user.id).single())
  expect(await read()).toMatchObject({ last_name: '', gcash: '0917 123 4567' })

  await page.getByRole('button', { name: 'Remove QR code' }).click()
  await page.getByLabel('GCash number').fill('')
  await save.click()
  await expect(save).toBeDisabled()
  await expect.poll(read).toEqual({ last_name: '', gcash: null, maya: '+63 (918) 765-4321', pay_qr: null })
})

test('someone who owes can copy the number and open the QR code', async ({ page }) => {
  const [ana, ben, cat] = await Promise.all(['Ana', 'Ben', 'Cat'].map(createUser))
  await setPay(ana, { gcash: '0917 123 4567', maya: '0918-765-4321', pay_qr: QR })
  const bill = await createBill(ana, [ben, cat])
  await addDebt(bill, ana.id, { [cat.id]: 900, [ben.id]: 300 })
  await login(page, ben)
  await openBalances(page, bill)

  // His own debt comes first, although Cat's is larger.
  await expect(page.getByRole('listitem').first()).toContainText('You pay Ana User')
  await expect(page.getByText('Between other people')).toBeVisible()
  await page.getByRole('button', { name: 'Copy GCash number' }).click()
  await expect(page.getByText('GCash number copied')).toBeVisible()
  expect(await copied(page)).toBe('09171234567')
  await page.getByRole('button', { name: 'Copy Maya number' }).click()
  await expect.poll(() => copied(page)).toBe('09187654321')

  await page.getByRole('button', { name: 'Show QR' }).click()
  const dialog = page.getByRole('dialog', { name: 'QR code of Ana User' })
  await expect(dialog.getByAltText('Payment QR code of Ana User')).toHaveAttribute('src', QR)
  await expect(dialog.getByText('₱300.00')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
})

test('a guest who owes sees the payment details too', async ({ page }) => {
  const ana = await createUser('Ana')
  await setPay(ana, { gcash: '0917 123 4567', pay_qr: QR })
  const bill = await createBill(ana)
  const { token } = await ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'Gina' }))
  const { guest_id } = await ok(admin.from('bill_members').select('guest_id').eq('bill_id', bill.id).eq('member_type', 'guest').single())
  await addDebt(bill, ana.id, { [guest_id]: 80 })
  await page.goto(`/bills/${bill.id}#guest=${token}`)
  await page.getByRole('button', { name: 'Balances', exact: true }).click()
  await expect(page.getByText('0917 123 4567')).toBeVisible()
  await expect(page.getByText('Ask the host to record it')).toBeVisible()
  await page.getByRole('button', { name: 'Show QR' }).click()
  await expect(page.getByAltText('Payment QR code of Ana User')).toBeVisible()
})

test('someone who is owed can remind people, and is asked to add a number', async ({ page }) => {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  await setPay(ben, { gcash: '0999 999 9999' })
  const bill = await createBill(ana, [ben])
  await addDebt(bill, ana.id, { [ben.id]: 1050 })
  await login(page, ana)
  await openBalances(page, bill)
  await expect(page.getByText('Ben User pays you')).toBeVisible()
  await page.getByRole('button', { name: 'Remind Ben User' }).click()
  await expect(page.getByText('Reminder copied')).toBeVisible()
  const link = new URL(`/join?code=${bill.code}`, page.url()).href
  expect(await copied(page)).toBe(
    `Hi Ben! A friendly reminder: you owe me ₱1,050.00 for "${bill.name}".\nThank you!\n${link}`)

  await page.getByRole('link', { name: /Add your GCash or Maya number/ }).click()
  await page.getByLabel('GCash number').fill('0917 123 4567')
  await page.getByRole('button', { name: 'Update payment details' }).click()
  await expect(page.getByText('Payment details saved')).toBeVisible()

  await openBalances(page, bill)
  await expect(page.getByText('Ben User pays you')).toBeVisible()
  await expect(page.getByRole('link', { name: /Add your GCash/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remind Ben User' }).click()
  await expect.poll(() => copied(page)).toContain('GCash: 0917 123 4567')
  expect(await copied(page)).not.toContain('0999')
})

test('part of a debt can be paid, and the rest stays', async ({ page }) => {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  await ok(admin.from('profiles').update({ last_name: '' }).eq('id', ben.id))
  const bill = await createBill(ana, [ben])
  await addDebt(bill, ana.id, { [ben.id]: 1050 })
  await login(page, ben)
  await openBalances(page, bill)

  await page.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByText('Paid to Ana User')).toBeVisible()
  await expect(page.getByText('Nothing will be left to pay.')).toBeVisible()
  await page.getByRole('button', { name: 'Paid partially' }).click()
  const amount = page.getByLabel('Amount paid')
  await expect(amount).toBeFocused()
  for (const [value, message] of [['0', 'above zero'], ['', 'above zero'], ['-5', 'above zero'], ['1050.01', 'more than the ₱1,050.00 owed']]) {
    await amount.fill(value)
    await page.getByRole('button', { name: 'Save payment' }).click()
    await expect(page.getByRole('dialog').getByText(message)).toBeVisible()
  }
  await amount.fill('400.50')
  await expect(page.getByText('₱649.50 will be left to pay.')).toBeVisible()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Payment saved. ₱649.50 left.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'You owe Ana ₱649.50' })).toBeVisible()
  await expect(page.getByText('₱400.50 already paid')).toBeVisible()
  await expect(page.getByText('Ben paid Ana User ₱400.50')).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'You owe Ana ₱1,050.00' })).toBeVisible()
})

test('a payment can go to someone other than the suggested person', async ({ page }) => {
  const [ana, ben, cat] = await Promise.all(['Ana', 'Ben', 'Cat'].map(createUser))
  const bill = await createBill(ana, [ben, cat])
  await addDebt(bill, ana.id, { [ben.id]: 500 })
  await addDebt(bill, cat.id, { [ben.id]: 200 })
  await login(page, ben)
  await openBalances(page, bill)

  await page.getByRole('button', { name: 'Record payment' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Record payment' })
  await expect(dialog.getByText('You owe ₱700.00 on this bill.')).toBeVisible()
  await expect(dialog.getByText('₱500.00', { exact: true })).toBeVisible()
  await expect(dialog.getByText('₱200.00 will be left to pay.')).toBeVisible()

  await dialog.getByLabel('Paid to').selectOption({ label: 'Cat User' })
  await expect(dialog.getByText('₱200.00', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Paid partially' }).click()
  await dialog.getByLabel('Amount paid').fill('200.01')
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await expect(dialog.getByText('more than the ₱200.00 this person is still owed')).toBeVisible()
  await dialog.getByLabel('Amount paid').fill('150')
  await dialog.getByRole('button', { name: 'Save payment' }).click()

  await expect(page.getByText('Payment saved. ₱550.00 left.')).toBeVisible()
  await expect(page.getByText('Ben User paid Cat User ₱150.00')).toBeVisible()
  await expect(page.getByText('₱150.00 already paid')).toBeVisible()
  const saved = await ok(admin.from('payments').select('from_id, to_id, amount').eq('bill_id', bill.id))
  expect(saved).toEqual([{ from_id: ben.id, to_id: cat.id, amount: 150 }])
})

test('someone who is owed can only record payments to themselves', async ({ page }) => {
  const [ana, ben, cat] = await Promise.all(['Ana', 'Ben', 'Cat'].map(createUser))
  const bill = await createBill(ana, [ben, cat])
  await addDebt(bill, ana.id, { [ben.id]: 500 })
  await addDebt(bill, cat.id, { [ben.id]: 200 })
  await login(page, cat)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Record payment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Record payment' })
  await expect(dialog.getByText('Ben User owes ₱700.00 on this bill.')).toBeVisible()
  await expect(dialog.getByText('Paid to you')).toBeVisible()
  await expect(dialog.getByLabel('Paid to')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Ben User paid Cat User ₱200.00')).toBeVisible()
})

test('the host records who a guest paid', async ({ page }) => {
  const [ana, cat] = await Promise.all(['Ana', 'Cat'].map(createUser))
  const bill = await createBill(ana, [cat])
  await ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'Gina' }))
  const { guest_id } = await ok(admin.from('bill_members').select('guest_id').eq('bill_id', bill.id).eq('member_type', 'guest').single())
  await addDebt(bill, ana.id, { [guest_id]: 500 })
  await addDebt(bill, cat.id, { [guest_id]: 200 })
  await login(page, ana)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Record payment' }).first().click()
  await page.getByLabel('Paid to').selectOption({ label: 'Cat User' })
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Gina paid Cat User ₱200.00')).toBeVisible()
})

test('the summary says who pays whom, and when all is settled', async ({ page }) => {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  await setPay(ana, { gcash: '0917 123 4567' })
  const bill = await createBill(ana, [ben])
  await addDebt(bill, ana.id, { [ana.id]: 250, [ben.id]: 250 })
  await login(page, ben)
  await openBalances(page, bill)
  const share = page.getByRole('button', { name: 'Share summary' })
  await share.click()
  await expect(page.getByText('Summary copied')).toBeVisible()
  expect(await copied(page)).toBe(
    `${bill.name}\nTotal spent: ₱500.00\n\nWho pays whom:\n- Ben User pays Ana User ₱250.00`)

  await page.getByRole('button', { name: 'Record payment' }).click()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Everyone is settled up.')).toBeVisible()
  await share.click()
  await expect.poll(() => copied(page)).toContain('All settled')
})

test('someone added by the host can choose to show their payment details', async ({ page }) => {
  const [host, payee] = await Promise.all([createUser('Host'), createUser('Payee')])
  await setPay(payee, { gcash: '0917 000 1111' })
  const bill = await createBill(host, [payee])
  await addDebt(bill, payee.id, { [host.id]: 50 })
  await login(page, payee)
  await openBalances(page, bill)
  await page.getByRole('button', { name: 'Show my details' }).click()
  await expect(page.getByText('can now see them')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show my details' })).toHaveCount(0)
})
