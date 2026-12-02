import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { parse } from 'yaml'

/** Stubs the API with documented examples from docs/api/openapi.yaml. */
type Spec = {
  paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, { example?: unknown }>; $ref?: string }> }>>
  components: { responses: Record<string, { content: Record<string, { example?: unknown }> }> }
}
const spec = parse(readFileSync(resolve(import.meta.dirname, '../../docs/api/openapi.yaml'), 'utf8')) as Spec

export function example(path: string, method: string, status: string): unknown {
  const response = spec.paths[path][method].responses[status]
  if (response.$ref) return spec.components.responses[response.$ref.split('/').pop()!].content['application/json'].example
  return response.content!['application/json'].example
}

export async function mockApi(page: Page, { signedIn }: { signedIn: boolean }) {
  let session = signedIn
  await page.route('**/sanctum/csrf-cookie', (route) =>
    route.fulfill({ status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=e2e; Path=/' } }),
  )
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const key = `${route.request().method()} ${url.pathname}`
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    switch (key) {
      case 'GET /api/v1/me':
        return session ? json(200, example('/api/v1/me', 'get', '200')) : json(401, example('/api/v1/me', 'get', '401'))
      case 'POST /api/v1/auth/login':
        session = true
        return json(200, example('/api/v1/auth/login', 'post', '200'))
      case 'POST /api/v1/auth/logout':
        session = false
        return route.fulfill({ status: 204 })
      case 'GET /api/v1/dashboard/today':
        return json(200, example('/api/v1/dashboard/today', 'get', '200'))
      case 'GET /api/v1/notifications':
        return json(200, example('/api/v1/notifications', 'get', '200'))
      case 'GET /api/v1/notifications/unread-count':
        return json(200, example('/api/v1/notifications/unread-count', 'get', '200'))
      case 'POST /api/v1/notifications/read-all':
        return route.fulfill({ status: 204 })
      case 'GET /api/v1/legal/current':
        return json(200, example('/api/v1/legal/current', 'get', '200'))
      case 'GET /api/v1/water/day':
        return json(200, example('/api/v1/water/day', 'get', '200'))
      case 'GET /api/v1/water-entries':
        return json(200, example('/api/v1/water-entries', 'get', '200'))
      case 'GET /api/v1/sleep-logs':
        return json(200, example('/api/v1/sleep-logs', 'get', '200'))
      case 'GET /api/v1/mood-checkins':
        return json(200, example('/api/v1/mood-checkins', 'get', '200'))
      case 'GET /api/v1/emotion-tags':
        return json(200, example('/api/v1/emotion-tags', 'get', '200'))
      case 'GET /api/v1/gratitude-entries':
        return json(200, example('/api/v1/gratitude-entries', 'get', '200'))
      case 'GET /api/v1/activities':
        return json(200, example('/api/v1/activities', 'get', '200'))
      case 'GET /api/v1/activity-types':
        return json(200, example('/api/v1/activity-types', 'get', '200'))
      case 'GET /api/v1/care-routines':
        return json(200, example('/api/v1/care-routines', 'get', '200'))
      case 'GET /api/v1/meals':
        return json(200, example('/api/v1/meals', 'get', '200'))
      case 'GET /api/v1/focus-sessions/current':
        return json(200, { data: null })
      case 'GET /api/v1/focus-sessions':
        return json(200, example('/api/v1/focus-sessions', 'get', '200'))
      case 'GET /api/v1/habits':
        return json(200, example('/api/v1/habits', 'get', '200'))
      case 'GET /api/v1/planner/day':
        return json(200, example('/api/v1/planner/day', 'get', '200'))
      case 'GET /api/v1/calendar':
        return json(200, example('/api/v1/calendar', 'get', '200'))
      case 'GET /api/v1/tasks':
        return json(200, url.searchParams.get('view') === 'undated' ? { data: [], meta: { next_cursor: null, per_page: 100 } } : example('/api/v1/tasks', 'get', '200'))
      case 'GET /api/v1/routine-blocks':
        return json(200, example('/api/v1/routine-blocks', 'get', '200'))
      case 'GET /api/v1/goals':
        return json(200, example('/api/v1/goals', 'get', '200'))
      case 'GET /api/v1/journal-entries':
        return json(200, example('/api/v1/journal-entries', 'get', '200'))
      case 'GET /api/v1/journal-entries/0193a0e2-0000-7000-8000-000000001901':
        return json(200, example('/api/v1/journal-entries/{id}', 'get', '200'))
      case 'GET /api/v1/journal-drafts/new':
      case 'GET /api/v1/journal-drafts/0193a0e2-0000-7000-8000-000000001901':
        return json(200, { data: null })
      case 'GET /api/v1/journal-tags':
        return json(200, example('/api/v1/journal-tags', 'get', '200'))
      case 'GET /api/v1/reflection-templates':
        return json(200, example('/api/v1/reflection-templates', 'get', '200'))
      case 'GET /api/v1/notes':
        return json(200, example('/api/v1/notes', 'get', '200'))
      case 'GET /api/v1/skills':
        return json(200, example('/api/v1/skills', 'get', '200'))
      case 'GET /api/v1/courses':
        return json(200, example('/api/v1/courses', 'get', '200'))
      case 'GET /api/v1/library-items':
        return json(200, example('/api/v1/library-items', 'get', '200'))
      // Phase 11 notifications settings and reports.
      case 'GET /api/v1/me/notification-preferences':
        return json(200, example('/api/v1/me/notification-preferences', 'get', '200'))
      case 'GET /api/v1/me/quiet-hours':
        return json(200, example('/api/v1/me/quiet-hours', 'get', '200'))
      case 'GET /api/v1/reports/weekly':
        return json(200, example('/api/v1/reports/weekly', 'get', '200'))
      case 'GET /api/v1/reports/monthly':
        return json(200, example('/api/v1/reports/monthly', 'get', '200'))
      // Phase 10 finance.
      case 'GET /api/v1/finance/summary':
        return json(200, example('/api/v1/finance/summary', 'get', '200'))
      case 'GET /api/v1/finance-categories':
        return json(200, url.searchParams.get('kind') === 'income'
          ? { data: [{ id: '0193a0e2-0000-7000-8000-000000002011', kind: 'income', name: 'Salary', is_default: true, position: 0, record_count: 1, version: 1 }] }
          : example('/api/v1/finance-categories', 'get', '200'))
      case 'GET /api/v1/expenses':
        return json(200, example('/api/v1/expenses', 'get', '200'))
      case 'GET /api/v1/incomes':
        return json(200, example('/api/v1/incomes', 'get', '200'))
      case 'GET /api/v1/budgets':
        return json(200, example('/api/v1/budgets', 'get', '200'))
      case 'GET /api/v1/savings-goals':
        return json(200, example('/api/v1/savings-goals', 'get', '200'))
      case 'GET /api/v1/savings-goals/0193a0e2-0000-7000-8000-000000002051':
        return json(200, example('/api/v1/savings-goals/{id}', 'get', '200'))
      case 'GET /api/v1/journal-attachments/0193a0e2-0000-7000-8000-000000001921':
        // 1x1 PNG
        return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') })
      default:
        return json(404, { error: { code: 'not_found', message: `Unmocked ${key}` } })
    }
  })
}
