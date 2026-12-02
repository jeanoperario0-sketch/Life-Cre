import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * Real stack, Phase 08: habits, tasks, routine blocks, events, planner and calendar.
 * Fictional seeded member e2e@example.test / correct-horse-battery (local only).
 * Names carry the project and a timestamp because runs share one member; each test removes what it made.
 */
test.setTimeout(600_000)

async function signIn(page: Page) {
  await page.goto('/today')
  await expect(page).toHaveURL(/\/sign-in/)
  await page.getByLabel('Email').fill('e2e@example.test')
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/today$/)
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** The planner's date field holds the member-zone date being shown. */
async function shownDate(page: Page): Promise<string> {
  return page.locator('#planner-date').inputValue()
}

/** Deletes from the open dialog only, so a list behind it can never be hit by mistake. */
async function confirmDelete(page: Page, what: string) {
  await page.getByRole('dialog').getByRole('button', { name: `Delete ${what}` }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: `Delete ${what}` }).click()
}

test('habit: create, tick, persist, untick, skip, delete (FR-HAB-001..005, ADR-0018)', async ({ page }, testInfo) => {
  const name = `Stretch ${testInfo.project.name} ${Date.now()}`
  await signIn(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plan', exact: true }).click()
  await expect(page).toHaveURL(/\/plan\/day/)
  await page.getByRole('navigation', { name: 'Plan' }).getByRole('link', { name: 'Habits' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Habits' })).toBeVisible()

  await page.getByRole('button', { name: 'New habit' }).first().click()
  let dialog = page.getByRole('dialog', { name: 'New habit' })
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByRole('button', { name: 'Save habit' }).click()
  await expect(page.getByText('Habit saved')).toBeVisible()

  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name }) })
  const tick = card.getByRole('button', { name: `${name}, done today` })
  await expect(tick).toHaveAttribute('aria-pressed', 'false')
  await tick.click()
  await expect(tick).toHaveAttribute('aria-pressed', 'true')

  // Stored on the server, not only in the page.
  await page.reload()
  await expect(card.getByRole('button', { name: `${name}, done today` })).toHaveAttribute('aria-pressed', 'true')

  // Untick, then skip: neutral, with an undo.
  await card.getByRole('button', { name: `${name}, done today` }).click()
  await expect(card.getByRole('button', { name: `${name}, done today` })).toHaveAttribute('aria-pressed', 'false')
  await card.getByRole('button', { name: 'Skip today' }).click()
  await expect(page.getByText('Skipped for today. Your streak is safe.')).toBeVisible()
  await expect(card.getByText('Skipped today')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Undo skip' })).toBeVisible()
  await expectAccessible(page)

  await card.getByRole('button', { name: `Manage ${name}` }).click()
  dialog = page.getByRole('dialog', { name: 'Manage habit' })
  await expect(dialog).toBeVisible()
  await confirmDelete(page, 'habit')
  await expect(page.getByRole('heading', { name })).toHaveCount(0)
})

test('task: add with time and weekly repeat, see it on Today, finish it, find the next one (FR-PLAN-001, 005)', async ({ page }, testInfo) => {
  const title = `Water plants ${testInfo.project.name} ${Date.now()}`
  await signIn(page)
  await page.goto('/plan/day')
  const today = await shownDate(page)

  await page.getByRole('button', { name: 'Add task' }).click()
  const dialog = page.getByRole('dialog', { name: 'New task' })
  await dialog.getByLabel('Title').fill(title)
  await dialog.getByLabel('Time (optional)').fill('23:30')
  await dialog.getByRole('radio', { name: 'High' }).click()
  await dialog.getByRole('radio', { name: 'Every week' }).click()
  await dialog.getByRole('button', { name: 'Save task' }).click()
  await expect(page.getByText('Task saved')).toBeVisible()

  const tasks = page.getByRole('region', { name: /^Tasks/ })
  await expect(tasks.getByText(title)).toBeVisible()
  await expectAccessible(page)

  // Today's Plan card lists it (FR-CORE-012).
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Plan' }).getByText(title)).toBeVisible()
  await page.goBack()

  // Finishing a repeating task creates the next one a week later.
  await tasks.getByRole('button', { name: `${title}, done` }).click()
  await expect(page.getByText(/Done\. The next one is on/)).toBeVisible()
  await expect(tasks.getByRole('button', { name: `${title}, done` })).toHaveAttribute('aria-pressed', 'true')

  await page.goto(`/plan/day?date=${addDays(today, 7)}`)
  const next = page.getByRole('region', { name: /^Tasks/ })
  await expect(next.getByRole('button', { name: `${title}, done` })).toHaveAttribute('aria-pressed', 'false')

  // Clean up both.
  await next.getByRole('button', { name: new RegExp(`^${title}`) }).last().click()
  await page.getByRole('dialog', { name: 'Edit task' }).getByLabel('Title').waitFor()
  await confirmDelete(page, 'task')
  await expect(next.getByText(title)).toHaveCount(0)
  await page.goto(`/plan/day?date=${today}`)
  await page.getByRole('region', { name: /^Tasks/ }).getByRole('button', { name: new RegExp(`^${title}`) }).last().click()
  await page.getByRole('dialog', { name: 'Edit task' }).getByLabel('Title').waitFor()
  await confirmDelete(page, 'task')
  await expect(page.getByRole('region', { name: /^Tasks/ }).getByText(title)).toHaveCount(0)
})

test('routine block across midnight: both days, archive, restore, delete (FR-PLAN-003, US-072)', async ({ page }, testInfo) => {
  const name = `Night ${testInfo.project.name} ${Date.now()}`
  await signIn(page)
  await page.goto('/plan/day')

  await page.getByRole('button', { name: 'Add' }).click()
  await page.getByRole('menuitem', { name: 'Routine block' }).click()
  const dialog = page.getByRole('dialog', { name: 'New routine block' })
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByLabel('Starts', { exact: true }).fill('23:00')
  await dialog.getByLabel('Ends', { exact: true }).fill('06:30')
  await expect(dialog.getByText('Ends the next morning.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Saturday', exact: true }).click()
  await dialog.getByRole('button', { name: 'Sunday', exact: true }).click()
  // Monday to Friday are on by default, so the block now runs every day.
  await expect(dialog.getByRole('group', { name: 'Days' }).getByRole('button', { pressed: false })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Save block' }).click()
  await expect(page.getByText('Routine block saved')).toBeVisible()

  const routine = page.getByRole('region', { name: 'Routine' })
  await expect(routine.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible()

  // Next morning shows the carried-over part.
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(routine.getByRole('button', { name: new RegExp(`${name}.*From last night`) })).toBeVisible()
  await page.getByRole('button', { name: 'Today' }).click()

  // Archive takes it off the day; restore brings it back.
  await routine.getByRole('button', { name: new RegExp(name) }).last().click()
  await page.getByRole('dialog', { name: 'Edit routine block' }).getByRole('button', { name: 'Archive' }).click()
  await expect(page.getByText('Routine block archived. Its reminder is paused.')).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(name) })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show archived routine blocks' }).click()
  const archived = page.getByRole('region', { name: 'Archived routine blocks' })
  await archived.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText('Routine block restored')).toBeVisible()
  await expect(routine.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible()
  await expectAccessible(page)

  await routine.getByRole('button', { name: new RegExp(name) }).last().click()
  await page.getByRole('dialog', { name: 'Edit routine block' }).getByLabel('Name').waitFor()
  await confirmDelete(page, 'routine block')
  await expect(page.getByRole('button', { name: new RegExp(name) })).toHaveCount(0)
})

test('weekly event: calendar, change only this one, delete the series (FR-PLAN-004, US-073)', async ({ page }, testInfo) => {
  const title = `Yoga ${testInfo.project.name} ${Date.now()}`
  const changed = `${title} (moved)`
  await signIn(page)
  await page.goto('/plan/day')
  const today = await shownDate(page)

  await page.getByRole('button', { name: 'Add' }).click()
  await page.getByRole('menuitem', { name: 'Event' }).click()
  let dialog = page.getByRole('dialog', { name: 'New event' })
  await dialog.getByLabel('Title').fill(title)
  await dialog.getByLabel('Starts', { exact: true }).fill('10:00')
  await dialog.getByLabel('Ends', { exact: true }).fill('11:00')
  await dialog.getByRole('radio', { name: 'Every week' }).click()
  await dialog.getByRole('button', { name: 'Save event' }).click()
  await expect(page.getByText('Event saved')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Events' }).getByText(title)).toBeVisible()

  // The week view and the next week both show it.
  await page.goto(`/plan/calendar?view=week&date=${addDays(today, 7)}`)
  await expect(page.getByRole('button', { name: new RegExp(`Event:.*${title}`) })).toBeVisible()
  await page.getByRole('radio', { name: 'Month' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expectAccessible(page)

  // Change only today's occurrence.
  await page.goto(`/plan/day?date=${today}`)
  await page.getByRole('region', { name: 'Events' }).getByRole('button', { name: new RegExp(title) }).click()
  dialog = page.getByRole('dialog', { name: 'Edit event' })
  await dialog.getByLabel('Title').fill(changed)
  await dialog.getByRole('button', { name: 'Save event' }).click()
  await dialog.getByRole('button', { name: 'Change only this event' }).click()
  await expect(page.getByText('Event saved')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Events' }).getByText(changed)).toBeVisible()
  await page.goto(`/plan/day?date=${addDays(today, 7)}`)
  const nextWeek = page.getByRole('region', { name: 'Events' })
  await expect(nextWeek.getByText(title, { exact: true })).toBeVisible()

  // Delete from the first date with "this and following": the whole series goes.
  await page.goto(`/plan/day?date=${today}`)
  await page.getByRole('region', { name: 'Events' }).getByRole('button', { name: new RegExp(title) }).click()
  dialog = page.getByRole('dialog', { name: 'Edit event' })
  await dialog.getByRole('button', { name: 'Delete…' }).click()
  await dialog.getByRole('button', { name: 'Delete this and following events' }).click()
  await expect(page.getByText('Event deleted')).toBeVisible()
  await expect(page.getByText(new RegExp(title))).toHaveCount(0)
  await page.goto(`/plan/day?date=${addDays(today, 7)}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText(new RegExp(title))).toHaveCount(0)
})
