import { defineConfig, devices } from '@playwright/test'

/**
 * Full-stack run: Vite dev server → real Laravel API (docker compose --profile serve up -d api) → PostgreSQL.
 * No API mocks. Needs a fictional member seeded as e2e@example.test (see frontend/README.md).
 */
export default defineConfig({
  testDir: './e2e-real',
  reporter: [['list']],
  workers: 1,
  // `php artisan serve` over a Windows bind mount answers in ~5 s per request locally; allow for it.
  timeout: 300_000,
  expect: { timeout: 30_000 },
  use: { baseURL: 'http://localhost:5199', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
  ],
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
