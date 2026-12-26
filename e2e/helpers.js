import { test as base, expect } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
if (!/\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  throw new Error(`Refusing to run: tests create users and need a local Supabase, got ${url}`)
}

export const PASSWORD = 'Passw0rd!'
export const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
/** A separate client with only the public key, as an attacker would have. */
export const publicClient = () => createClient(url, process.env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, storageKey: uid() },
})

export async function signedInClient(user) {
  const client = publicClient()
  await ok(client.auth.signInWithPassword({ email: user.email, password: PASSWORD }))
  return client
}

export const uid = () => Math.random().toString(36).slice(2, 10)

export async function ok(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

export async function createUser(firstName = 'Test') {
  const id = uid()
  const email = `${id}@example.com`
  const username = `u${id}`
  const { user } = await ok(admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: 'User', nickname: firstName, username },
  }))
  return { id: user.id, email, username, name: `${firstName} User` }
}

/** Creates a bill directly in the database, with the host and any other users as members. */
export async function createBill(host, members = [], name = `Bill ${uid()}`) {
  const bill = await ok(admin.from('bills')
    .insert({ name, code: uid().slice(0, 6).toUpperCase().padEnd(6, 'X'), host_id: host.id })
    .select().single())
  // The database adds the host as a member by itself.
  await ok(admin.from('bill_members').insert(
    members.map((m) => ({ bill_id: bill.id, user_id: m.id, role: 'member', member_type: 'registered' })),
  ))
  return bill
}

export async function login(page, user) {
  await page.goto('/login')
  await page.getByLabel('Email or username').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await expect(page).toHaveURL(/\/dashboard/)
}

export async function addExpense(page, { name, amount, paidBy }) {
  await page.getByRole('button', { name: 'Add Expense' }).click()
  await page.getByPlaceholder('Expense name').fill(name)
  await page.getByPlaceholder('0.00').first().fill(String(amount))
  await page.locator('select').first().selectOption({ label: paidBy })
}

/** Net balance per member as saved in the database, in centavos. */
export async function netBalances(billId) {
  const expenses = await ok(admin.from('expenses').select('*, expense_splits(*)').eq('bill_id', billId))
  const net = {}
  for (const e of expenses) {
    net[e.paid_by] = (net[e.paid_by] || 0) + Math.round(e.amount * 100)
    for (const s of e.expense_splits) net[s.user_id] = (net[s.user_id] || 0) - Math.round(s.amount * 100)
  }
  return net
}

/** Waits for the newest email to `to` and returns the first auth link in it. */
export async function emailLink(to) {
  const mail = process.env.MAILPIT_URL
  let link
  await expect.poll(async () => {
    const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()
    if (!found.messages?.length) return false
    const msg = await (await fetch(`${mail}/api/v1/message/${found.messages[0].ID}`)).json()
    link = msg.HTML.match(/href="([^"]*\/verify[^"]*)"/)?.[1].replaceAll('&amp;', '&')
    return Boolean(link)
  }, { timeout: 10_000 }).toBe(true)
  return link
}

// Fails a test when the page throws an uncaught exception.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await use(page)
    expect(errors, 'uncaught page errors').toEqual([])
  },
})
export { expect }
