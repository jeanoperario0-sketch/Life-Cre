import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

/**
 * Phase 13 cross-browser run: the same mocked suite on Firefox, WebKit (Safari engine) and the smallest
 * supported width. Run with `npx playwright test -c playwright.browsers.config.ts`.
 * WebKit on Windows approximates Safari; it is not a substitute for testing on real iOS and macOS devices.
 */
export default defineConfig({
  ...base,
  // axe runs on several pages per test; Firefox and WebKit are 2-3x slower than Chromium on Windows.
  timeout: 120_000,
  projects: [
    { name: 'firefox-desktop', use: { browserName: 'firefox', viewport: { width: 1280, height: 800 } } },
    { name: 'webkit-desktop', use: { browserName: 'webkit', viewport: { width: 1280, height: 800 } } },
    { name: 'webkit-iphone', use: { ...devices['iPhone 13'] } },
    { name: 'chromium-320', use: { browserName: 'chromium', viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true } },
  ],
})
