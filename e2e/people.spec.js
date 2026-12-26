import { test, expect, admin, ok, createUser, createBill, login, signedInClient, publicClient, netBalances } from './helpers'

const addGuest = async (host, bill, first, last) =>
  ok((await signedInClient(host)).rpc('add_guest', { p_bill: bill.id, p_first_name: first, p_last_name: last }))

async function openMembers(page, host, bill) {
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await page.getByRole('button', { name: /^Members/ }).click()
}

async function moreMenu(page, item) {
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

/** An expense split equally between `people`, dated before anyone who joins later. */
async function equalExpense(bill, payer, people, amount) {
  const expense = await ok(admin.from('expenses')
    .insert({ bill_id: bill.id, name: `Food ${amount}`, amount, paid_by: payer.id, split_type: 'equal' }).select().single())
  await ok(admin.from('expense_splits').insert(
    people.map((p) => ({ expense_id: expense.id, user_id: p.id, amount: amount / people.length }))))
}

test('several people are added in a row: recent, by name, and by username', async ({ page }) => {
  const [host, ben, dan] = await Promise.all(['Host', 'Ben', 'Dan'].map(createUser))
  const old = await createBill(host, [ben])
  await addGuest(host, old, 'Gina', 'Guest')
  const bill = await createBill(host)
  await openMembers(page, host, bill)
  await page.getByRole('button', { name: 'Add Member' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add Member' })

  await dialog.getByRole('button', { name: 'Ben User' }).click()
  await expect(dialog.getByText('2 people on this bill')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Ben User' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Gina Guest' }).click()
  await expect(dialog.getByText('3 people on this bill')).toBeVisible()

  await dialog.getByLabel('Add a friend by name').fill('Mia')
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('4 people on this bill')).toBeVisible()
  await expect(dialog.getByLabel('Add a friend by name')).toHaveValue('')
  await dialog.getByLabel('Add a friend by name').fill('mia')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Someone with that name is already on this bill')).toBeVisible()

  await dialog.getByRole('button', { name: 'Add their email too' }).click()
  await dialog.getByLabel('Add a friend by name').fill('Lea Santos')
  await dialog.getByLabel(/Their email/).fill(`lea-${bill.code}@example.com`)
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(dialog.getByText('5 people on this bill')).toBeVisible()

  await dialog.getByLabel('Find someone with an account').fill(`@${dan.username}`)
  await dialog.getByRole('button', { name: new RegExp(dan.username) }).click()
  await expect(dialog.getByText('6 people on this bill')).toBeVisible()
  await expect(dialog.getByText('On this bill', { exact: true })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Members (6)' })).toBeVisible()
  await expect(page.getByText(`lea-${bill.code}@example.com`)).toBeVisible()
  await expect(page.getByText("Hasn't opened the bill yet")).toHaveCount(3)
  const rows = await ok(admin.from('bill_members').select('user_id').eq('bill_id', bill.id).not('user_id', 'is', null))
  expect(rows.map((r) => r.user_id).sort()).toEqual([host.id, ben.id, dan.id].sort())
})

test('the host sends a guest their own link', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const host = await createUser('Host')
  const bill = await createBill(host)
  await addGuest(host, bill, 'Ben')
  await openMembers(page, host, bill)
  await page.getByRole('button', { name: 'Copy link for Ben' }).click()
  await expect(page.getByText('Link copied. Send it only to Ben.')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  const phone = await (await browser.newContext()).newPage()
  await phone.goto(link)
  await expect(phone.getByRole('heading', { name: bill.name })).toBeVisible()
  await phone.getByRole('button', { name: 'Members (2)' }).click()
  await expect(phone.getByRole('button', { name: /Copy link for|Remove/ })).toHaveCount(0)
  await phone.context().close()
})

test('when copying is blocked, the host still gets the link', async ({ page }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  await addGuest(host, bill, 'Ben')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } })
  })
  await openMembers(page, host, bill)
  await page.getByRole('button', { name: 'Copy link for Ben' }).click()
  await expect(page.getByLabel('Private link for Ben')).toHaveValue(new RegExp(`/bills/${bill.id}#guest=`))
})

test('a late joiner can be added to earlier equal expenses, or left out', async ({ page }) => {
  const [ana, ben, cat] = await Promise.all(['Ana', 'Ben', 'Cat'].map(createUser))
  const bill = await createBill(ana)
  await equalExpense(bill, ana, [ana], 100)
  await equalExpense(bill, ana, [ana], 50)
  for (const late of [ben, cat]) await ok((await signedInClient(late)).rpc('join_bill', { p_code: bill.code }))

  await login(page, ana)
  await page.goto(`/bills/${bill.id}`)
  const notice = page.getByText("Ben joined after 2 expenses and isn't in them.")
  for (const tab of [/^Members/, 'Balances', /^Expenses/]) {
    await page.getByRole('button', { name: tab }).first().click()
    await expect(notice).toBeVisible()
  }
  await page.getByRole('button', { name: 'Add Ben to them' }).click()
  await expect(page.getByText('Ben added to 2 expenses')).toBeVisible()
  await expect(notice).toHaveCount(0)
  expect(await netBalances(bill.id)).toEqual({ [ana.id]: 7500, [ben.id]: -7500 })

  const other = page.getByText("Cat joined after 2 expenses and isn't in them.")
  await expect(other).toBeVisible()
  await page.getByRole('button', { name: 'Leave as is' }).click()
  await expect(other).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Members (3)' })).toBeVisible()
  await expect(other).toHaveCount(0)
  expect((await netBalances(bill.id))[cat.id]).toBeUndefined()
})

test('only the host is asked about late joiners', async ({ page }) => {
  const [ana, ben] = await Promise.all(['Ana', 'Ben'].map(createUser))
  const bill = await createBill(ana)
  await equalExpense(bill, ana, [ana], 100)
  await ok((await signedInClient(ben)).rpc('join_bill', { p_code: bill.code }))
  await login(page, ben)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
  await expect(page.getByText(/joined after/)).toHaveCount(0)
})

test('a new bill can start with the people of an earlier one', async ({ page }) => {
  const [host, ben] = await Promise.all([createUser('Host'), createUser('Ben')])
  const [old, alone] = [await createBill(host, [ben], 'Baguio trip'), await createBill(host, [], 'Just me')]
  await addGuest(host, old, 'Gina')
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', old.id))
  await login(page, host)
  await page.getByRole('button', { name: 'New Bill' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create New Bill' })
  await expect(dialog.getByText(/invite code/i)).toHaveCount(0)
  await dialog.getByLabel(/Same people as/).selectOption({ label: 'Baguio trip (3 people)' })
  await expect(dialog.getByRole('option', { name: new RegExp(alone.name) })).toHaveCount(0)
  await dialog.getByLabel('Bill name').fill('Baguio again')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Baguio again' })).toBeVisible()
  await page.getByRole('button', { name: 'Members (3)' }).click()
  for (const name of ['Host User', 'Ben User', 'Gina']) await expect(page.getByText(name, { exact: true })).toBeVisible()
})

test('the host deletes a bill after a clear warning, also when archived', async ({ page }) => {
  const host = await createUser('Host')
  const [bill, archived] = await Promise.all([createBill(host), createBill(host)])
  await equalExpense(bill, host, [host], 100)
  await equalExpense(bill, host, [host], 50)
  await ok(admin.from('bills').update({ status: 'archived' }).eq('id', archived.id))
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await moreMenu(page, 'Delete bill')
  const dialog = page.getByRole('dialog', { name: 'Delete Bill?' })
  await expect(dialog.getByText('2 expenses will be lost')).toBeVisible()
  await expect(dialog.getByText("This can't be undone.")).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeFocused()
  await moreMenu(page, 'Delete bill')
  await dialog.getByRole('button', { name: 'Yes, Delete' }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  await page.goto(`/bills/${archived.id}`)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await page.getByRole('menuitem', { name: 'Delete bill' }).click()
  await dialog.getByRole('button', { name: 'Yes, Delete' }).click()
  await expect(page).toHaveURL(/\/archive/)
  expect(await ok(admin.from('bills').select('id').eq('host_id', host.id))).toEqual([])
})

test('the More menu works from the keyboard', async ({ page }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  const more = page.getByRole('button', { name: 'More', exact: true })
  await more.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Rename bill' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Archive bill' })).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: 'Delete bill' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(more).toBeFocused()
  await moreMenu(page, 'Archive bill')
  await page.getByRole('button', { name: 'Yes, Archive' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
})

test('a member leaves, but not while they are part of an expense', async ({ page }) => {
  const [host, ben] = await Promise.all([createUser('Host'), createUser('Ben')])
  const [free, busy] = await Promise.all([createBill(host, [ben]), createBill(host, [ben])])
  await equalExpense(busy, host, [host, ben], 100)
  await login(page, ben)
  await page.goto(`/bills/${busy.id}`)
  await moreMenu(page, 'Leave bill')
  await page.getByRole('button', { name: 'Yes, Leave' }).click()
  await expect(page.getByText('You are part of expenses on this bill')).toBeVisible()
  await page.goto(`/bills/${free.id}`)
  await moreMenu(page, 'Leave bill')
  await page.getByRole('button', { name: 'Yes, Leave' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('button', { name: busy.name })).toBeVisible()
  await expect(page.getByText(free.name)).toHaveCount(0)
})

test('a guest leaves and can no longer open the bill', async ({ page }) => {
  const bill = await createBill(await createUser('Host'))
  const { token } = await ok(publicClient().rpc('join_by_name', { p_code: bill.code, p_first_name: 'Gina' }))
  await page.goto(`/bills/${bill.id}#guest=${token}`)
  await expect(page.getByRole('button', { name: 'Members (2)' })).toBeVisible()
  await moreMenu(page, 'Leave bill')
  await page.getByRole('button', { name: 'Yes, Leave' }).click()
  await expect(page).toHaveURL(/\/join/)
  await expect(page.getByText('You left the bill')).toBeVisible()
  expect(await ok(admin.from('bill_members').select('id').eq('bill_id', bill.id))).toHaveLength(1)
  await page.goto(`/bills/${bill.id}`)
  await expect(page).toHaveURL(/\/login/)
})

test('a weak signal does not throw anybody off the bill they are looking at', async ({ page }) => {
  const host = await createUser('Host')
  const bill = await createBill(host)
  await login(page, host)
  await page.goto(`/bills/${bill.id}`)
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible()
  await page.route('**/rpc/get_bill', (route) => route.abort())
  const failed = page.waitForEvent('requestfailed')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await failed
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(new RegExp(bill.id))
  await expect(page.getByRole('heading', { name: 'No expenses yet' })).toBeVisible()
})
