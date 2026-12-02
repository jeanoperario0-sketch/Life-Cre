import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/**
 * Real stack: Sanctum SPA session + CSRF + owner-scoped API + PostgreSQL.
 * Fictional seeded member e2e@example.test / correct-horse-battery (local only).
 */
test('sign in, log water, mood, sleep and gratitude, and see Today update', async ({ page }, testInfo) => {
  await page.goto('/today')
  await expect(page).toHaveURL(/\/sign-in/)
  await page.getByLabel('Email').fill('e2e@example.test')
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/today$/)

  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('link', { name: 'Self-care', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Self-care' })).toBeVisible()

  // Water
  const water = page.getByRole('region', { name: 'Water' })
  const before = Number(await water.getByRole('progressbar', { name: 'Water today' }).getAttribute('aria-valuenow'))
  await water.getByRole('button', { name: 'Add a glass' }).click()
  await expect(page.getByText(/250 ml added/)).toBeVisible()
  await expect.poll(async () => Number(await water.getByRole('progressbar').getAttribute('aria-valuenow'))).toBeGreaterThan(before)

  // Mood
  await page.getByRole('region', { name: 'How you feel' }).getByRole('button', { name: 'Log how you feel' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('radio', { name: 'Good' }).click()
  await dialog.getByRole('button', { name: 'Calm' }).click()
  await dialog.getByRole('button', { name: 'Save mood' }).click()
  await expect(page.getByText('Mood saved')).toBeVisible()

  // Sleep (defaults: yesterday 23:00 → today 07:00 in the profile zone). A second identical log must be rejected.
  const sleep = page.getByRole('region', { name: 'Sleep' })
  await sleep.getByRole('button', { name: 'Log sleep' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Save sleep' }).click()
  const saved = page.getByText('Sleep saved')
  const overlap = dialog.getByText('This overlaps sleep you already logged. Change the times or edit that entry.')
  await expect(saved.or(overlap)).toBeVisible()
  if (await saved.isVisible()) {
    await sleep.getByRole('button', { name: 'Log sleep' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Save sleep' }).click()
    await expect(page.getByRole('dialog').getByText('This overlaps sleep you already logged. Change the times or edit that entry.')).toBeVisible()
  }
  await page.keyboard.press('Escape')

  // Gratitude linked to today's mood
  await page.getByRole('region', { name: 'Gratitude' }).getByRole('button', { name: 'Add gratitude' }).click()
  dialog = page.getByRole('dialog')
  // Unique per run: earlier runs leave entries for the same member and day.
  const thanks = `Real-stack check ${testInfo.project.name} ${Date.now()}`
  await dialog.getByLabel('Gratitude item 1').fill(thanks)
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Gratitude saved')).toBeVisible()
  await expect(page.getByText(thanks)).toBeVisible()

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await page.screenshot({ path: testInfo.outputPath(`self-care-${testInfo.project.name}.png`), fullPage: true })

  // Today reflects the new data
  await nav.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('region', { name: 'How you feel' }).getByText('Last check-in: Good')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Journal' }).getByText('You wrote today. Nice.')).toBeVisible()

  // Sign out ends the session on the server
  await page.getByRole('button', { name: 'Account menu for Rin' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  const me = await page.request.get('/api/v1/me', { headers: { Accept: 'application/json' } })
  expect(me.status()).toBe(401)
})

test('log activity and a meal, time a focus session, and check off a routine step', async ({ page }, testInfo) => {
  test.setTimeout(240_000)
  const tag = `${testInfo.project.name}-${Date.now()}`
  await page.goto('/sign-in')
  await page.getByLabel('Email').fill('e2e@example.test')
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/today$/)
  await page.goto('/self-care')

  // Activity: type + defaults (now, 30 min, moderate)
  await page.getByRole('region', { name: 'Activity' }).getByRole('button', { name: 'Log activity' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Walk' }).click()
  await dialog.getByRole('button', { name: 'Save activity' }).click()
  await expect(page.getByText('Activity saved')).toBeVisible()

  // Meal note
  await page.getByRole('region', { name: 'Meals' }).getByRole('button', { name: 'Add meal note' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('What did you eat?').fill(`Soup ${tag}`)
  await dialog.getByRole('button', { name: 'Save meal note' }).click()
  await expect(page.getByText('Meal note saved')).toBeVisible()

  // Focus: start, then stop and save
  const focus = page.getByRole('region', { name: 'Focus' })
  const stop = focus.getByRole('button', { name: 'Stop and save' })
  if (await stop.isVisible()) await stop.click()
  await focus.getByRole('button', { name: 'Start focus' }).click()
  await expect(focus.getByRole('timer')).toBeVisible()
  await focus.getByRole('button', { name: 'Stop and save' }).click()
  await expect(focus.getByRole('button', { name: 'Start focus' })).toBeVisible()

  // Routine with two steps; checking one shows 50 % from the server
  const routines = page.getByRole('region', { name: 'Routines' })
  await routines.getByRole('button', { name: 'New routine' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name').fill(`Skincare ${tag}`)
  await dialog.getByLabel('Step 1', { exact: true }).fill('Cleanse')
  await dialog.getByLabel('Step 2', { exact: true }).fill('Moisturise')
  await dialog.getByRole('button', { name: 'Save routine' }).click()
  await expect(page.getByText('Routine saved')).toBeVisible()
  const card = routines.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `Skincare ${tag}` }) })
  await card.getByRole('checkbox', { name: 'Cleanse' }).click()
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 of 2 steps, 50%')

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
  await page.screenshot({ path: testInfo.outputPath(`self-care-r2-${testInfo.project.name}.png`), fullPage: true })
})
