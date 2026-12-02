import { defineConfig, devices } from '@playwright/test'

/**
 * Production smoke tests and post-release verification (Phase 14). Read-only: they never create, change or
 * delete member data, so they are safe against production.
 *
 *   SMOKE_BASE_URL=https://staging.example.com npx playwright test -c playwright.smoke.config.ts
 *
 * SMOKE_EMAIL / SMOKE_PASSWORD (a synthetic account) turn on the signed-in checks. SMOKE_INSECURE_TLS=1 accepts
 * a self-signed certificate (local release rehearsal only).
 */
const baseURL = process.env.SMOKE_BASE_URL
if (!baseURL) throw new Error('Set SMOKE_BASE_URL to the environment origin, for example https://staging.example.com')
const insecure = process.env.SMOKE_INSECURE_TLS === '1'

export default defineConfig({
  testDir: './e2e-smoke',
  reporter: [['list']],
  retries: 1,
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL,
    ignoreHTTPSErrors: insecure,
    trace: 'retain-on-failure',
    launchOptions: insecure ? { args: ['--ignore-certificate-errors'] } : undefined,
  },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
  ],
})
