import { test as base, expect, type ConsoleMessage, type Page, type Worker } from '@playwright/test'

/*
 * The offline foundation end to end, on the built app under /life-os-app/ (playwright.offline.config.ts).
 * Real OPFS storage, real erase, real offline open through the service worker, a real second tab.
 *
 * Every test is watched for three things (the `watch` fixture, automatic):
 *  - no request leaves the app: every URL starts with the preview origin + /life-os-app/. `data:` and `blob:`
 *    URLs are excluded on purpose: they are read from memory, never sent over the network (the backup download
 *    is a blob: URL). Requests from the page, its dedicated workers and the service worker are all recorded.
 *  - no console error, from the page, its workers or the service worker;
 *  - no Content-Security-Policy violation (a `securitypolicyviolation` listener reports each one as an error).
 */

const BASE = '/life-os-app/'
const PIN = '246810'
const NAME = 'Rin'

interface Watch {
  requests: string[]
  errors: string[]
}

/** Console errors the app is allowed to cause, each with its reason. Empty: none are allowed. */
const ALLOWED_ERRORS: { pattern: RegExp; reason: string }[] = []

const test = base.extend<{ watch: Watch }>({
  watch: [
    async ({ context, baseURL }, use) => {
      const watch: Watch = { requests: [], errors: [] }
      const onConsole = (where: string) => (message: ConsoleMessage) => {
        if (message.type() === 'error') watch.errors.push(`${where}: ${message.text()}`)
      }
      const onWorker = (where: string) => (worker: Worker) => worker.on('console', onConsole(`${where} ${worker.url()}`))
      const onPage = (page: Page) => page.on('worker', onWorker('worker'))
      context.on('request', (request) => watch.requests.push(request.url()))
      context.on('console', onConsole('page'))
      context.on('weberror', (error) => watch.errors.push(`page error: ${error.error().message}`))
      context.on('serviceworker', onWorker('service worker'))
      context.on('page', onPage)
      context.pages().forEach(onPage)
      await context.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          console.error(`CSP violation: ${e.violatedDirective} blocked ${e.blockedURI}`)
        })
      })

      await use(watch)

      const own = new URL(BASE, baseURL).href
      const outside = watch.requests.filter((url) => !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith(own))
      expect.soft(outside, `requests outside ${own}`).toEqual([])
      const unexpected = watch.errors.filter((error) => !ALLOWED_ERRORS.some((allowed) => allowed.pattern.test(error)))
      expect.soft(unexpected, 'console errors or CSP violations').toEqual([])
    },
    { auto: true },
  ],
})

async function setUp(page: Page, { name, pin }: { name: string; pin: string }) {
  await expect(page.getByRole('heading', { name: 'Set up Life OS' })).toBeVisible()
  await page.getByLabel('Your name (optional)').fill(name)
  await page.getByLabel('PIN', { exact: true }).fill(pin)
  await page.getByLabel('Confirm PIN').fill(pin)
  await page.getByRole('button', { name: 'Set up Life OS' }).click()
  await expectToday(page, name)
}

/** Today, signed in as `name`: the greeting heading and the account menu that shows the name. */
async function expectToday(page: Page, name: string) {
  await expect(page).toHaveURL(new RegExp(`${BASE}today$`))
  await expect(page.getByRole('heading', { level: 1, name: /^(Good (morning|afternoon|evening)|Still up\?)$/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: "Today didn't load" })).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Account menu for ${name}` })).toBeVisible()
}

async function unlock(page: Page, pin: string) {
  await expect(page.getByRole('heading', { name: 'Unlock Life OS' })).toBeVisible()
  await page.getByLabel('PIN', { exact: true }).fill(pin)
  await page.getByRole('button', { name: 'Unlock' }).click()
}

/** Waits until the service worker is installed, active and controls this page. */
async function controlledByServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (navigator.serviceWorker.controller) return
    await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
  })
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(new RegExp(`${BASE}sw\\.js$`))
}

async function firstRun(page: Page) {
  await page.goto(BASE)
  await setUp(page, { name: NAME, pin: PIN })
}

test('first run: set up with a PIN and land on Today with the name shown', async ({ page }) => {
  await firstRun(page)
  await page.getByRole('button', { name: `Account menu for ${NAME}` }).click()
  await expect(page.getByRole('menu').getByText(NAME, { exact: true })).toBeVisible()
})

test('lock and unlock: a reload locks, a wrong PIN is refused, the right PIN opens Today', async ({ page }) => {
  await firstRun(page)
  await page.reload()
  await unlock(page, '135791')
  await expect(page.getByText("That PIN isn't right.")).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Unlock Life OS' })).toBeVisible()
  await unlock(page, PIN)
  await expectToday(page, NAME)
})

test('works offline: after the first load the app opens and unlocks with no network', async ({ page, context }) => {
  await firstRun(page)
  await controlledByServiceWorker(page)

  await context.setOffline(true)
  const reloaded = await page.reload()
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  // The page came from the service worker's cache, not the network.
  expect(reloaded?.fromServiceWorker()).toBe(true)
  await unlock(page, PIN)
  await expectToday(page, NAME)

  // A deep link opens offline too, and unlocking returns to it.
  const deep = await page.goto(`${BASE}settings/backup`)
  expect(deep?.fromServiceWorker()).toBe(true)
  await unlock(page, PIN)
  await expect(page).toHaveURL(new RegExp(`${BASE}settings/backup$`))
  await expect(page.getByRole('heading', { level: 1, name: 'Backup and data' })).toBeVisible()
})

test('no outside requests: setup, unlock, pages, offline open and backup stay under the base path', async ({ page, context, watch }) => {
  await firstRun(page)
  await controlledByServiceWorker(page)
  for (const path of ['self-care', 'journal', 'money', 'settings/backup']) {
    await page.goto(`${BASE}${path}`)
    await unlock(page, PIN)
    await expect(page).toHaveURL(new RegExp(`${BASE}${path}$`))
  }
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download backup' }).click()
  await download
  await context.setOffline(true)
  await page.reload()
  await unlock(page, PIN)
  await expect(page.getByRole('heading', { level: 1, name: 'Backup and data' })).toBeVisible()

  // The recording really covers the database worker (its wasm) and the service worker (its precache fill).
  expect(watch.requests.some((url) => url.endsWith('.wasm'))).toBe(true)
  expect(watch.requests.some((url) => url.endsWith('/sw.js'))).toBe(true)
  // The fixture checks every recorded URL after the test.
})

test('backup round trip: download, erase, set up again, restore with the old PIN', async ({ page }, testInfo) => {
  await firstRun(page)
  await page.goto(`${BASE}settings/backup`)
  await unlock(page, PIN)

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download backup' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/\.lifeos$/)
  const file = testInfo.outputPath(download.suggestedFilename())
  await download.saveAs(file)
  await expect(page.getByText(/^Last backup:/)).toBeVisible()

  await page.getByRole('link', { name: 'Erase Life OS on this device' }).click()
  await expect(page.getByRole('heading', { name: 'Erase Life OS' })).toBeVisible()
  await page.getByLabel('Type ERASE to confirm').fill('ERASE')
  await page.getByRole('button', { name: 'Erase everything' }).click()

  // A different name and PIN, so the restore visibly brings the old ones back.
  await setUp(page, { name: 'Someone new', pin: '13579135' })
  await page.goto(`${BASE}settings/backup`)
  await unlock(page, '13579135')
  await page.getByLabel('Backup file').setInputFiles(file)
  await page.getByRole('button', { name: 'Restore this backup' }).click()
  await page.getByLabel('PIN used for this backup').fill(PIN)
  await page.getByRole('button', { name: 'Replace my data' }).click()

  await expect(page.getByText('Backup restored. Unlock with the PIN you used when you made it.')).toBeVisible()
  await unlock(page, PIN)
  // Unlocking returns to the page the restore started from, with the old profile back.
  await expect(page.getByRole('heading', { level: 1, name: 'Backup and data' })).toBeVisible()
  await expect(page.getByRole('button', { name: `Account menu for ${NAME}` })).toBeVisible()
  await page.getByRole('link', { name: 'Today', exact: true }).filter({ visible: true }).first().click()
  await expectToday(page, NAME)
})

test('second tab: shows that Life OS is open elsewhere, and Retry opens it once the first tab is closed', async ({ page, context }) => {
  await firstRun(page)

  const second = await context.newPage()
  await second.goto(BASE)
  await expect(second.getByRole('heading', { name: 'Life OS is open in another tab or window' })).toBeVisible()
  await expect(second.getByRole('button', { name: 'Retry' })).toBeVisible()

  await page.close()
  await second.getByRole('button', { name: 'Retry' }).click()
  await expect(second.getByRole('heading', { name: 'Unlock Life OS' })).toBeVisible()
})
