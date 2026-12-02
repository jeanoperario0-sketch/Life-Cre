import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'
import type { Habit } from './api'

const example = () => contractExample<{ data: Habit[] }>('/api/v1/habits', 'get', '200')
const stretch = () => example().data[0]

function record() {
  const calls: { path: string; method: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const text = request.method === 'GET' ? '' : await request.text()
    calls.push({ path: new URL(request.url).pathname, method: request.method, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

describe('Habits page', () => {
  it('lists habits with a supportive summary and a seven-day ribbon (FR-HAB-003)', async () => {
    const { container } = renderRoute('/habits')
    const card = (await screen.findByRole('heading', { name: 'Morning stretch' })).closest('li')!
    expect(within(card).getByText('Mon, Wed, Fri')).toBeInTheDocument()
    expect(within(card).getByText('4-day streak · best 9 days · 85% of planned days in the last 30')).toBeInTheDocument()
    const ribbon = within(card).getByRole('list', { name: 'Morning stretch, last 7 days' })
    expect(within(ribbon).getAllByRole('listitem')).toHaveLength(7)
    expect(within(ribbon).getByText(/Mon, Nov 30: Done/)).toBeInTheDocument()
    expect(within(ribbon).getByText(/Today, not done yet/)).toBeInTheDocument()
    // Count habit, streaks hidden by the member: rate only, and the week target.
    const water = screen.getByRole('heading', { name: 'Drink water' }).closest('li')!
    expect(within(water).getByText('5 times a week · 1 of 5 this week')).toBeInTheDocument()
    expect(within(water).getByText('64% of planned days in the last 30')).toBeInTheDocument()
    expect(within(water).getByText('3 of 8')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'What the day marks mean' })).toBeInTheDocument()
    expect(screen.queryByText(/missed|lost|broken/i)).not.toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('ticks, counts and skips today with the habit day API (FR-HAB-002, ADR-0018)', async () => {
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/habits/:id/:kind/:date', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: stretch() })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/habits')
    await user.click(await screen.findByRole('button', { name: 'Morning stretch, done today', pressed: false }))
    await user.click(screen.getByRole('button', { name: 'One more Drink water' }))
    await user.click(screen.getAllByRole('button', { name: 'Skip today' })[0])
    expect(calls).toEqual([
      { path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/completions/2026-12-02', method: 'PUT', body: null },
      { path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000103/completions/2026-12-02', method: 'PUT', body: { count: 4 } },
      { path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/skips/2026-12-02', method: 'PUT', body: null },
    ])
    expect(await screen.findByText('Skipped for today. Your streak is safe.')).toBeInTheDocument()
  })

  it('does not offer a skip for habits planned a number of times a week', async () => {
    renderRoute('/habits')
    const water = (await screen.findByRole('heading', { name: 'Drink water' })).closest('li')!
    expect(within(water).queryByRole('button', { name: 'Skip today' })).not.toBeInTheDocument()
  })

  it('shows an undo for a skipped day', async () => {
    server.use(http.get('*/api/v1/habits', () => HttpResponse.json({ data: [{ ...stretch(), day: { ...stretch().day, status: 'skipped' } }] })))
    renderRoute('/habits')
    expect(await screen.findByText('Skipped today')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo skip' })).toBeInTheDocument()
  })

  it('creates a count habit on certain days and validates before sending (US-050)', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/habits', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: stretch() }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/habits')
    await user.click(await screen.findByRole('button', { name: 'New habit' }))
    const dialog = await screen.findByRole('dialog', { name: 'New habit' })
    await user.click(within(dialog).getByRole('button', { name: 'Save habit' }))
    expect(within(dialog).getByText('Give the habit a name.')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Name'), 'Glasses of water')
    await user.click(within(dialog).getByRole('radio', { name: 'Count up to a target' }))
    await user.click(within(dialog).getByRole('radio', { name: 'On certain days' }))
    await user.click(within(dialog).getByRole('button', { name: 'Friday', pressed: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Save habit' }))
    expect(calls).toEqual([
      {
        path: '/api/v1/habits',
        method: 'POST',
        body: {
          name: 'Glasses of water',
          description: null,
          life_area: null,
          completion_type: 'count',
          daily_target: 8,
          schedule: { type: 'weekdays', weekdays: [1, 2, 3, 4], times_per_week: null },
        },
      },
    ])
  })

  it('changes the schedule from today and backfills a past day (FR-HAB-004, P-07)', async () => {
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/habits/:id/schedule', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: stretch() })
      }),
      http.put('*/api/v1/habits/:id/completions/:date', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...stretch(), day: { date: '2026-12-01', scheduled: false, status: 'unscheduled', count: 1 } } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/habits')
    await user.click(await screen.findByRole('button', { name: 'Manage Morning stretch' }))
    const dialog = await screen.findByRole('dialog', { name: 'Manage habit' })
    expect(within(dialog).getByText('A new schedule applies from today. Past days keep the schedule they had.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Every day' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save schedule' }))
    await user.click(within(dialog).getByRole('button', { name: /Mark Tuesday, Dec 1 done/ }))
    expect(calls).toEqual([
      { path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/schedule', method: 'PUT', body: { type: 'daily', weekdays: null, times_per_week: null } },
      { path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/completions/2026-12-01', method: 'PUT', body: null },
    ])
  })

  it('lets the member hide streak numbers (ADR-0018)', async () => {
    const { calls, push } = record()
    const me = contractExample<{ data: Record<string, unknown> }>('/api/v1/me', 'get', '200')
    server.use(
      http.patch('*/api/v1/me', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ ...me, data: { ...me.data, show_streaks: false, version: 2 } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/habits')
    const box = await screen.findByRole('checkbox', { name: 'Show streak numbers' })
    expect(box).toBeChecked()
    await user.click(box)
    expect(calls).toEqual([{ path: '/api/v1/me', method: 'PATCH', body: { show_streaks: false, version: 1 } }])
    expect(await screen.findByText('Streaks hidden')).toBeInTheDocument()
  })

  it('invites the first habit when there are none', async () => {
    server.use(http.get('*/api/v1/habits', () => HttpResponse.json({ data: [] })))
    renderRoute('/habits')
    expect(await screen.findByText('No habits yet')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New habit' })).toHaveLength(2)
  })

  it('shows archived habits on request and restores one (FR-HAB-005)', async () => {
    const { calls, push } = record()
    server.use(
      http.get('*/api/v1/habits', ({ request }) =>
        HttpResponse.json({ data: new URL(request.url).searchParams.get('archived') ? [{ ...stretch(), archived_at: '2026-11-30T10:00:00Z' }] : example().data }),
      ),
      http.post('*/api/v1/habits/:id/restore', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: stretch() })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/habits')
    await user.click(await screen.findByRole('button', { name: 'Show archived habits' }))
    const archived = await screen.findByRole('region', { name: 'Archived habits' })
    await user.click(await within(archived).findByRole('button', { name: 'Restore' }))
    expect(calls).toEqual([{ path: '/api/v1/habits/0193a0e2-0000-7000-8000-000000000101/restore', method: 'POST', body: null }])
  })
})
