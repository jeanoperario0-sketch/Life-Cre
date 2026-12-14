import { defineConfig } from '@playwright/test'

/**
 * The built app as members get it: offline, single-device, under the published base path /life-os-app/.
 * Real SQLite (opfs-sahpool) in a real Worker, the real service worker, real downloads and file inputs; no mocks
 * and no server but `vite preview` serving dist/. Each test gets a fresh browser context, so a fresh, empty OPFS.
 *
 * LIFEOS_BASE is set here, in Node, never through Git Bash (which rewrites "/life-os-app/" into a Windows path).
 * One worker: the specs are slow (PBKDF2 at 600,000 iterations, a wasm database) and share one preview server.
 */
const PORT = 4391
const BASE = '/life-os-app/'

export default defineConfig({
  testDir: './e2e-offline',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The service worker is under test: offline opening depends on it.
    serviceWorkers: 'allow',
    acceptDownloads: true,
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run build && npx vite preview --base ${BASE} --port ${PORT} --strictPort`,
    env: { LIFEOS_BASE: BASE },
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
