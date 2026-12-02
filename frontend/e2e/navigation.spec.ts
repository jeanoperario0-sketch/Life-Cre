import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockApi } from './api-mock'

const PRIMARY = [
  { label: 'Today', path: '/today', heading: /Good (morning|afternoon|evening)|Still up\?/ },
  { label: 'Self-care', path: '/self-care', heading: 'Self-care' },
  { label: 'Plan', path: '/plan/day', heading: /day,/i },
  { label: 'Journal', path: '/journal', heading: 'Journal' },
  { label: 'Money', path: '/money', heading: 'Money' },
]

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, 'page scrolls horizontally').toBeLessThanOrEqual(0)
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

test.describe('signed in', () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page, { signedIn: true })
  })

  test('journal parts and the editor fit the screen without serious a11y issues (Phase 09)', async ({ page }, testInfo) => {
    const parts = [
      { path: '/journal', heading: 'Journal', ready: () => page.getByText('A slow morning') },
      { path: '/journal/notes', heading: 'Notes', ready: () => page.getByText('Books to borrow') },
      { path: '/journal/growth', heading: 'Growth', ready: () => page.getByRole('heading', { name: 'Spanish' }) },
      { path: '/journal/0193a0e2-0000-7000-8000-000000001901', heading: 'Edit free writing', ready: () => page.getByRole('img', { name: 'Image 1 in this entry' }) },
      { path: '/journal/new?type=reflection', heading: 'Reflection', ready: () => page.getByRole('option', { name: 'Sunday review' }) },
    ]
    for (const part of parts) {
      await page.goto(part.path)
      await expect(page.getByRole('heading', { level: 1, name: part.heading })).toBeVisible()
      await expect(part.ready()).toBeAttached()
      await expectNoHorizontalScroll(page)
      await expectAccessible(page)
      await page.screenshot({ path: testInfo.outputPath(`${part.path.replace(/\W+/g, '-')}-${testInfo.project.name}.png`), fullPage: true })
    }
  })

  test('money parts fit the screen without serious a11y issues (Phase 10)', async ({ page }, testInfo) => {
    const parts = [
      { path: '/money', heading: 'Money', ready: () => page.getByRole('img', { name: 'Food: 64% of the month' }) },
      { path: '/money/income', heading: 'Income', ready: () => page.getByText('Salary').first() },
      { path: '/money/budgets', heading: 'Budgets', ready: () => page.getByRole('img', { name: 'Overall: 106% of budget spent' }) },
      { path: '/money/savings', heading: 'Savings', ready: () => page.getByRole('progressbar', { name: 'Emergency fund progress' }) },
      { path: '/money/categories', heading: 'Categories', ready: () => page.getByRole('button', { name: 'Delete Food' }) },
    ]
    for (const part of parts) {
      await page.goto(part.path)
      await expect(page.getByRole('heading', { level: 1, name: part.heading })).toBeVisible()
      await expect(part.ready()).toBeAttached()
      await expectNoHorizontalScroll(page)
      await expectAccessible(page)
      await page.screenshot({ path: testInfo.outputPath(`${part.path.replace(/\W+/g, '-')}-${testInfo.project.name}.png`), fullPage: true })
    }
    await page.goto('/money')
    await page.getByRole('button', { name: 'Add expense' }).click()
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible()
    await expectAccessible(page)
    await page.screenshot({ path: testInfo.outputPath(`money-add-${testInfo.project.name}.png`) })
  })

  test('insights and notification settings fit the screen without serious a11y issues (Phase 11)', async ({ page }, testInfo) => {
    const pages = [
      { path: '/insights?week=2026-11-23', heading: 'Your week', ready: () => page.getByRole('img', { name: 'Average mood 3.4 on a scale of 1 to 5' }) },
      { path: '/insights?month=2026-11', heading: 'Your month', ready: () => page.getByRole('img', { name: 'Food: 67% of spending' }) },
      { path: '/settings', heading: 'Settings', ready: () => page.getByRole('link', { name: /quiet hours/ }) },
      { path: '/settings/notifications', heading: 'Notifications', ready: () => page.getByRole('switch', { name: 'Weekly summary in the app' }) },
    ]
    for (const p of pages) {
      await page.goto(p.path)
      await expect(page.getByRole('heading', { level: 1, name: p.heading })).toBeVisible()
      await expect(p.ready()).toBeAttached()
      await expectNoHorizontalScroll(page)
      await expectAccessible(page)
      await page.screenshot({ path: testInfo.outputPath(`${p.path.replace(/\W+/g, '-')}-${testInfo.project.name}.png`), fullPage: true })
    }
    // Phone: Insights is not in the bottom bar but is reachable from Today and the account menu (UX-D2 option a).
    await page.goto('/today')
    await expect(page.getByRole('link', { name: 'See your week' })).toBeVisible()
    const insightsInNav = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Insights', exact: true })
    if ((page.viewportSize()?.width ?? 0) < 640) await expect(insightsInNav).toBeHidden()
    else await expect(insightsInNav).toBeVisible()
  })

  test('primary navigation reaches every area, without horizontal scroll or serious a11y issues', async ({ page }, testInfo) => {
    await page.goto('/today')
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(page.getByRole('region', { name: 'Habits' })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`today-${testInfo.project.name}.png`), fullPage: true })

    for (const item of PRIMARY) {
      await nav.getByRole('link', { name: item.label, exact: true }).click()
      await expect(page).toHaveURL(item.path)
      await expect(page.getByRole('heading', { level: 1, name: item.heading })).toBeVisible()
      await expect(nav.getByRole('link', { name: item.label, exact: true })).toHaveAttribute('aria-current', 'page')
      await expectNoHorizontalScroll(page)
      await expectAccessible(page)
    }
  })

  test('plan pages (week, month, goals) fit the screen and pass axe, contrast included', async ({ page }, testInfo) => {
    for (const [path, heading] of [
      ['/plan/calendar?view=week&date=2026-12-02', /Nov 30|30 Nov/],
      ['/plan/calendar?view=month&date=2026-12-02', /December 2026/],
      ['/plan/goals', 'Goals'],
    ] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`${path.split('?')[0].replaceAll('/', '-')}-${path.includes('month') ? 'month-' : ''}${testInfo.project.name}.png`), fullPage: true })
      await expectNoHorizontalScroll(page)
      await expectAccessible(page)
    }
  })

  test('notifications and account menu work from the header', async ({ page }) => {
    await page.goto('/today')
    await page.getByRole('link', { name: 'Notifications, 1 unread' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    await expect(page.getByText('Time for your evening habits')).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Account menu for Rin' }).click()
    await page.getByRole('menuitem', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    // Phase 11: Notifications is the first built settings section.
    await page.getByRole('link', { name: /quiet hours/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
  })

  test('keyboard: skip link, focus moves to the page heading, account menu opens with Enter', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Keyboard flow checked on tablet and desktop')
    await page.goto('/today')
    await expect(page.getByRole('region', { name: 'Habits' })).toBeVisible()
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#main$/)

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Journal', exact: true }).press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Journal' })).toBeFocused()

    const account = page.getByRole('button', { name: 'Account menu for Rin' })
    await account.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(account).toBeFocused()
  })

  test('dark theme keeps contrast', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/today')
    await expect(page.getByRole('region', { name: 'Habits' })).toBeVisible()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await expectAccessible(page)
  })

  test('signing out returns to sign in', async ({ page }) => {
    await page.goto('/today')
    await page.getByRole('button', { name: 'Account menu for Rin' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
  })
})

test.describe('signed out', () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page, { signedIn: false })
  })

  test('protected pages redirect to sign in, then return after signing in', async ({ page }) => {
    await page.goto('/notifications')
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fnotifications$/)
    await expectAccessible(page)
    await expectNoHorizontalScroll(page)
    await page.getByLabel('Email').fill('rin@example.test')
    await page.getByLabel('Password').fill('correct-horse-battery')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL('/notifications')
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
  })

  test('public pages render and are reachable from the footer', async ({ page }) => {
    await page.goto('/welcome')
    await expect(page.getByRole('heading', { level: 1, name: 'Your whole day, in one place.' })).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Get support' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Get support' })).toBeVisible()
    await expect(page.getByText(/contact your local emergency services/)).toBeVisible()
    await page.goto('/register')
    await expect(page.getByRole('heading', { level: 1, name: 'Create your account' })).toBeVisible()
    await expectAccessible(page)
    await expectNoHorizontalScroll(page)
  })
})
