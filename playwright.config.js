import { defineConfig, devices } from '@playwright/test'

// Local Supabase keys, written by hand or by `supabase status` (see e2e/README.md)
process.loadEnvFile('.env.local')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 6,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
  },
})
