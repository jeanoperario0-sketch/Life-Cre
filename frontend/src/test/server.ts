import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { contractExample } from './contract'

/** Default handlers answer with contract examples. Tests override per case with server.use(). */
export const defaultHandlers = [
  http.get('*/sanctum/csrf-cookie', () => {
    document.cookie = 'XSRF-TOKEN=test-xsrf; path=/'
    return new HttpResponse(null, { status: 204 })
  }),
  // The on-device lock (worker route, not in the HTTP contract): unlocked unless a test says otherwise.
  http.get('*/api/v1/local/lock', () => HttpResponse.json({ data: { state: 'unlocked', auto_lock_minutes: 5 } })),
  // Backup status (worker route): a recent backup, so no reminder shows unless a test says otherwise.
  http.get('*/api/v1/local/backup/status', () =>
    HttpResponse.json({ data: { last_backup_at: '2026-12-01T08:00:00.000Z', reminder_due: false } }),
  ),
  http.get('*/api/v1/me', () => HttpResponse.json(contractExample('/api/v1/me', 'get', '200'))),
  http.get('*/api/v1/dashboard/today', () => HttpResponse.json(contractExample('/api/v1/dashboard/today', 'get', '200'))),
  http.get('*/api/v1/notifications/unread-count', () =>
    HttpResponse.json(contractExample('/api/v1/notifications/unread-count', 'get', '200')),
  ),
  http.get('*/api/v1/notifications', () => HttpResponse.json(contractExample('/api/v1/notifications', 'get', '200'))),
  http.post('*/api/v1/notifications/read-all', () => new HttpResponse(null, { status: 204 })),
  // Phase 07 R1 self-care
  http.get('*/api/v1/water/day', () => HttpResponse.json(contractExample('/api/v1/water/day', 'get', '200'))),
  http.get('*/api/v1/water-entries', () => HttpResponse.json(contractExample('/api/v1/water-entries', 'get', '200'))),
  http.get('*/api/v1/sleep-logs', () => HttpResponse.json(contractExample('/api/v1/sleep-logs', 'get', '200'))),
  http.get('*/api/v1/mood-checkins', () => HttpResponse.json(contractExample('/api/v1/mood-checkins', 'get', '200'))),
  http.get('*/api/v1/emotion-tags', () => HttpResponse.json(contractExample('/api/v1/emotion-tags', 'get', '200'))),
  http.get('*/api/v1/gratitude-entries', () => HttpResponse.json(contractExample('/api/v1/gratitude-entries', 'get', '200'))),
  http.get('*/api/v1/activities', () => HttpResponse.json(contractExample('/api/v1/activities', 'get', '200'))),
  http.get('*/api/v1/activity-types', () => HttpResponse.json(contractExample('/api/v1/activity-types', 'get', '200'))),
  http.get('*/api/v1/care-routines', () => HttpResponse.json(contractExample('/api/v1/care-routines', 'get', '200'))),
  http.get('*/api/v1/meals', () => HttpResponse.json(contractExample('/api/v1/meals', 'get', '200'))),
  http.get('*/api/v1/focus-sessions/current', () => HttpResponse.json({ data: null })),
  http.get('*/api/v1/focus-sessions', () => HttpResponse.json(contractExample('/api/v1/focus-sessions', 'get', '200'))),
  // Phase 08 habits
  http.get('*/api/v1/habits', () => HttpResponse.json(contractExample('/api/v1/habits', 'get', '200'))),
  // Phase 08 planner and goals
  http.get('*/api/v1/planner/day', () => HttpResponse.json(contractExample('/api/v1/planner/day', 'get', '200'))),
  http.get('*/api/v1/calendar', () => HttpResponse.json(contractExample('/api/v1/calendar', 'get', '200'))),
  http.get('*/api/v1/tasks', ({ request }) =>
    HttpResponse.json(new URL(request.url).searchParams.get('view') === 'undated' ? { data: [], meta: { next_cursor: null, per_page: 100 } } : contractExample('/api/v1/tasks', 'get', '200')),
  ),
  http.get('*/api/v1/routine-blocks', () => HttpResponse.json(contractExample('/api/v1/routine-blocks', 'get', '200'))),
  http.get('*/api/v1/events/:id', () => HttpResponse.json(contractExample('/api/v1/events/{id}', 'get', '200'))),
  http.get('*/api/v1/goals', () => HttpResponse.json(contractExample('/api/v1/goals', 'get', '200'))),
  http.get('*/api/v1/goals/:id', () => HttpResponse.json(contractExample('/api/v1/goals/{id}', 'get', '200'))),
  // Phase 09 journal, notes, growth. Drafts default to none; tests add one when they need it.
  http.get('*/api/v1/journal-entries', () => HttpResponse.json(contractExample('/api/v1/journal-entries', 'get', '200'))),
  http.post('*/api/v1/journal-entries/search', () => HttpResponse.json(contractExample('/api/v1/journal-entries/search', 'post', '200'))),
  http.get('*/api/v1/journal-entries/:id', () => HttpResponse.json(contractExample('/api/v1/journal-entries/{id}', 'get', '200'))),
  http.get('*/api/v1/journal-drafts/:entry', () => HttpResponse.json({ data: null })),
  http.get('*/api/v1/journal-tags', () => HttpResponse.json(contractExample('/api/v1/journal-tags', 'get', '200'))),
  http.get('*/api/v1/reflection-templates', () => HttpResponse.json(contractExample('/api/v1/reflection-templates', 'get', '200'))),
  http.get('*/api/v1/notes', () => HttpResponse.json(contractExample('/api/v1/notes', 'get', '200'))),
  http.get('*/api/v1/notes/:id', () => HttpResponse.json(contractExample('/api/v1/notes/{id}', 'get', '200'))),
  http.get('*/api/v1/skills', () => HttpResponse.json(contractExample('/api/v1/skills', 'get', '200'))),
  http.get('*/api/v1/courses', () => HttpResponse.json(contractExample('/api/v1/courses', 'get', '200'))),
  http.get('*/api/v1/library-items', () => HttpResponse.json(contractExample('/api/v1/library-items', 'get', '200'))),
  // Phase 11 notifications settings and reports.
  http.get('*/api/v1/me/notification-preferences', () => HttpResponse.json(contractExample('/api/v1/me/notification-preferences', 'get', '200'))),
  http.get('*/api/v1/me/quiet-hours', () => HttpResponse.json(contractExample('/api/v1/me/quiet-hours', 'get', '200'))),
  http.get('*/api/v1/reports/weekly', () => HttpResponse.json(contractExample('/api/v1/reports/weekly', 'get', '200'))),
  http.get('*/api/v1/reports/monthly', () => HttpResponse.json(contractExample('/api/v1/reports/monthly', 'get', '200'))),
  // Phase 10 finance.
  http.get('*/api/v1/finance/summary', () => HttpResponse.json(contractExample('/api/v1/finance/summary', 'get', '200'))),
  http.get('*/api/v1/finance-categories', ({ request }) =>
    new URL(request.url).searchParams.get('kind') === 'income'
      ? HttpResponse.json({ data: [{ id: '0193a0e2-0000-7000-8000-000000002011', kind: 'income', name: 'Salary', is_default: true, position: 0, record_count: 1, version: 1 }] })
      : HttpResponse.json(contractExample('/api/v1/finance-categories', 'get', '200')),
  ),
  http.get('*/api/v1/expenses', () => HttpResponse.json(contractExample('/api/v1/expenses', 'get', '200'))),
  http.get('*/api/v1/incomes', () => HttpResponse.json(contractExample('/api/v1/incomes', 'get', '200'))),
  http.get('*/api/v1/budgets', () => HttpResponse.json(contractExample('/api/v1/budgets', 'get', '200'))),
  http.get('*/api/v1/savings-goals', () => HttpResponse.json(contractExample('/api/v1/savings-goals', 'get', '200'))),
  http.get('*/api/v1/savings-goals/:id', () => HttpResponse.json(contractExample('/api/v1/savings-goals/{id}', 'get', '200'))),
  http.get('*/api/v1/journal-attachments/:id', () => new HttpResponse(null, { status: 200, headers: { 'Content-Type': 'image/png' } })),
]

export const server = setupServer(...defaultHandlers)

/** The device is locked: the guard sends every app page to the unlock screen. */
export const locked = http.get('*/api/v1/local/lock', () =>
  HttpResponse.json({ data: { state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 } }),
)
