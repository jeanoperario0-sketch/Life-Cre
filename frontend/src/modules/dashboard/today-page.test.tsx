import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { renderRoute } from '@/test/render'
import { server } from '@/test/server'
import type { TodaySummary } from './api'

function today(patch: Partial<TodaySummary>) {
  const body = contractExample<{ data: TodaySummary }>('/api/v1/dashboard/today', 'get', '200')
  return http.get('*/api/v1/dashboard/today', () => HttpResponse.json({ ...body, data: { ...body.data, ...patch } }))
}

describe('Today dashboard', () => {
  it('shows summaries from the API contract', async () => {
    renderRoute('/today')
    const habits = await screen.findByRole('region', { name: 'Habits' })
    expect(within(habits).getByText('2 of 5 done')).toBeInTheDocument()
    expect(within(habits).getByRole('progressbar', { name: 'Habits done today' })).toHaveAttribute('aria-valuetext', '2 of 5 habits done')
    expect(within(habits).getByText('Read 20 pages')).toBeInTheDocument()
    expect(within(habits).getByText('In progress · 3 of 8')).toBeInTheDocument()

    expect(within(screen.getByRole('region', { name: 'How you feel' })).getByText('Last check-in: Okay')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Water' })).getByText('750 ml of 2,000 ml')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Journal' })).getByText('What gave you energy today?')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Money this month' })).getByText('₱128.30')).toBeInTheDocument()
  })

  it('shows the local date from the API, not the device clock', async () => {
    renderRoute('/today')
    expect(await screen.findByText('Tuesday, December 1, 2026')).toBeInTheDocument()
  })

  it('omits sections for hidden areas', async () => {
    server.use(today({ money: null, mood: null }))
    renderRoute('/today')
    await screen.findByRole('region', { name: 'Habits' })
    expect(screen.queryByRole('region', { name: 'Money this month' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'How you feel' })).not.toBeInTheDocument()
  })

  const none = { habits: null, plan: null, mood: null, water: null, journal: null, money: null }

  it('says the areas arrive in coming updates when none is on this device yet, without sending the member to Settings', async () => {
    server.use(today(none))
    renderRoute('/today')
    expect(await screen.findByText('Nothing here yet')).toBeInTheDocument()
    expect(screen.getByText('Habits, Plan, Self-care, Journal and Money arrive on Today in coming updates.')).toBeInTheDocument()
    expect(screen.queryByText('All areas are hidden')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open settings' })).not.toBeInTheDocument()
  })

  it('invites an action when the member has hidden every area Today shows', async () => {
    const me = contractExample<{ data: Record<string, unknown> }>('/api/v1/me', 'get', '200')
    server.use(
      today(none),
      http.get('*/api/v1/me', () => HttpResponse.json({ ...me, data: { ...me.data, visible_modules: ['growth', 'insights'] } })),
    )
    renderRoute('/today')
    expect(await screen.findByText('All areas are hidden')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/settings')
  })

  it('shows an empty state when no habits are due', async () => {
    server.use(today({ habits: { due_count: 0, completed_count: 0, items: [] } }))
    renderRoute('/today')
    expect(await screen.findByText('No habits due today')).toBeInTheDocument()
  })

  it('shows an actionable error and retries', async () => {
    let calls = 0
    server.use(
      http.get('*/api/v1/dashboard/today', () => {
        calls += 1
        if (calls === 1) return HttpResponse.json({ error: { code: 'server_error', message: 'Something went wrong on our side. Try again.' } }, { status: 500 })
        return HttpResponse.json(contractExample('/api/v1/dashboard/today', 'get', '200'))
      }),
    )
    const user = userEvent.setup()
    renderRoute('/today')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("Today didn't load")).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'Habits' })).toBeInTheDocument()
  })

  it('points to Self-care for logging; only habits have controls here', async () => {
    renderRoute('/today')
    await screen.findByRole('region', { name: 'Habits' })
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Self-care' })).toHaveAttribute('href', '/self-care')
    expect(within(main).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(main).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('ticks a habit off from its row for the local date in the summary (FR-HAB-002)', async () => {
    const calls: { url: string; method: string; body: unknown }[] = []
    const habit = contractExample<{ data: unknown[] }>('/api/v1/habits', 'get', '200').data[0]
    server.use(
      http.all('*/api/v1/habits/:id/completions/:date', async ({ request }) => {
        calls.push({ url: new URL(request.url).pathname, method: request.method, body: request.method === 'PUT' ? await request.json().catch(() => null) : null })
        return HttpResponse.json({ data: habit })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/today')
    const habits = await screen.findByRole('region', { name: 'Habits' })
    await user.click(within(habits).getByRole('button', { name: /Read 20 pages/, pressed: false }))
    await user.click(within(habits).getByRole('button', { name: /Morning stretch/, pressed: true }))
    await user.click(within(habits).getByRole('button', { name: 'One more Drink water' }))
    expect(calls).toEqual([
      { url: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000104/completions/2026-12-01', method: 'PUT', body: null },
      { url: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/completions/2026-12-01', method: 'DELETE', body: null },
      { url: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000103/completions/2026-12-01', method: 'PUT', body: { count: 4 } },
    ])
  })

  it('labels a skipped habit without counting it against the day', async () => {
    server.use(
      today({
        habits: {
          due_count: 0,
          completed_count: 0,
          items: [{ id: '0193a0e2-0000-7000-8000-000000000101', name: 'Stretch', completion_type: 'check', daily_target: null, count: 0, status: 'skipped', scheduled_time: null, completed_at: null }],
        },
      }),
    )
    renderRoute('/today')
    expect(await screen.findByText('Skipped today')).toBeInTheDocument()
  })

  it("shows today's tasks, overdue count and routine blocks, linking to the day plan (FR-CORE-012)", async () => {
    renderRoute('/today')
    const plan = await screen.findByRole('region', { name: 'Plan' })
    expect(within(plan).getByText('2 tasks due')).toBeInTheDocument()
    expect(within(plan).getByText(/task is past its date/)).toBeInTheDocument()
    expect(within(within(plan).getByRole('list', { name: 'Tasks due today' })).getByText('Call landlord')).toBeInTheDocument()
    expect(within(within(plan).getByRole('list', { name: 'Routine today' })).getByText('Deep work')).toBeInTheDocument()
    expect(within(plan).getByRole('link', { name: 'Open your day' })).toHaveAttribute('href', '/plan/day')
  })

  it('leaves the plan card out when the Habits area is hidden', async () => {
    server.use(today({ plan: null }))
    renderRoute('/today')
    await screen.findByRole('region', { name: 'Habits' })
    expect(screen.queryByRole('region', { name: 'Plan' })).not.toBeInTheDocument()
  })
})
