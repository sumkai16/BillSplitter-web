import { defineConfig, devices } from '@playwright/test'

// Local Supabase keys, written by hand or by `supabase status` (see e2e/README.md)
process.loadEnvFile('.env.local')

// Another port lets a second copy of the project run its tests at the same time.
const PORT = process.env.E2E_PORT || 5173
const URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 6,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: URL,
    reuseExistingServer: true,
  },
})
