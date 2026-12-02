import { expect, test, type Page } from '@playwright/test'

/**
 * Post-release verification (docs/operations/runbooks/release.md). Read-only by design.
 * Credentials come from the environment and are never printed.
 */
const email = process.env.SMOKE_EMAIL
const password = process.env.SMOKE_PASSWORD

function collectProblems(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  return problems
}

test('serves the app over HTTPS with the security headers', async ({ request }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const headers = response.headers()
  expect(headers['content-security-policy']).toContain("script-src 'self'")
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['strict-transport-security']).toContain('max-age=')
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['server'] ?? '').not.toMatch(/\d/) // no version numbers
  expect(headers['x-powered-by']).toBeUndefined()
})

test('liveness and readiness checks pass', async ({ request }) => {
  expect((await request.get('/up')).status()).toBe(200)
  const ready = await request.get('/health/ready')
  const body = await ready.json()
  expect(body, JSON.stringify(body)).toMatchObject({ status: 'ok' })
  expect(ready.headers()['set-cookie']).toBeUndefined()
})

test('the API refuses anonymous access with the documented error', async ({ request }) => {
  const response = await request.get('/api/v1/me', { headers: { Accept: 'application/json' } })
  expect(response.status()).toBe(401)
  expect((await response.json()).error.code).toBe('unauthenticated')
  expect(response.headers()['cache-control']).toContain('no-store')
})

test('ships an installable PWA: manifest, icons and service worker', async ({ request, page }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'Life OS', display: 'standalone', start_url: '/today' })
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200)
  const sw = await request.get('/sw.js')
  expect(sw.status()).toBe(200)
  expect(sw.headers()['cache-control']).toContain('no-cache')

  await page.goto('/sign-in')
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  expect(new URL(scope).pathname).toBe('/')
  // Member data never enters Cache Storage (OFF-004).
  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname)
    return urls
  })
  expect(cached.length).toBeGreaterThan(0)
  expect(cached.filter((p) => p.startsWith('/api/') || p.startsWith('/sanctum/'))).toEqual([])
})

test('keeps the app shell available offline and says changes cannot be saved (OFF-001, OFF-004)', async ({ page, context }) => {
  await page.goto('/sign-in')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload() // now controlled by the worker
  await context.setOffline(true)
  try {
    await page.goto('/welcome')
    await expect(page.getByText(/You.re offline/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Life OS home' })).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})

test('the sign-in page loads without errors or blocked resources', async ({ page }) => {
  const problems = collectProblems(page)
  await page.goto('/today')
  await expect(page).toHaveURL(/\/sign-in/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // A 401 from /api/v1/me is the expected signed-out answer; anything else (CSP violations included) is not.
  expect(problems.filter((p) => !p.includes('401'))).toEqual([])
})

test.describe('signed in (read-only)', () => {
  test.skip(!email || !password, 'Set SMOKE_EMAIL and SMOKE_PASSWORD for a synthetic smoke account')
  // One signed-in pass per run: the smoke account is subject to the per-member API limit (P-36, 120 per minute)
  // and the sign-in limit (P-05, 5 per minute), like every member.

  test('signs in, opens every area, and signs out', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Signed-in pass runs on desktop only')
    const problems = collectProblems(page)
    await page.goto('/sign-in')
    await page.getByLabel('Email').fill(email!)
    await page.getByLabel('Password').fill(password!)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/today$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    for (const path of ['/self-care', '/plan/day', '/journal', '/money', '/insights', '/settings']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText(/didn.t load/)).toHaveCount(0)
    }

    await page.getByRole('button', { name: /^Account menu for / }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/sign-in/)
    expect(problems.filter((p) => !p.includes('401'))).toEqual([])
  })
})
