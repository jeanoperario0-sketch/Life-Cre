import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'
import type { CalendarEvent, PlannerDay, RoutineBlock, Task } from './api'

const day = () => contractExample<{ data: PlannerDay }>('/api/v1/planner/day', 'get', '200')
const task = (): Task => contractExample<{ data: Task[] }>('/api/v1/tasks', 'get', '200').data[1]
const series = () => contractExample<{ data: CalendarEvent }>('/api/v1/events/{id}', 'get', '200')
const blocks = () => contractExample<{ data: RoutineBlock[] }>('/api/v1/routine-blocks', 'get', '200')

/** Date and time inputs are set directly; typing into them is not reliable in jsdom. */
const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })

function record() {
  const calls: { path: string; method: string; query: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const text = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text()
    const url = new URL(request.url)
    calls.push({ path: url.pathname, method: request.method, query: url.search, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

describe('Plan → Day (FR-PLAN-002, US-071)', () => {
  it('shows the day in FR-PLAN-002 order: overdue, tasks, routine, habits, events', async () => {
    const { container } = renderRoute('/plan/day?date=2026-12-02')
    expect(await screen.findByRole('heading', { level: 1, name: /December 2, 2026/ })).toBeInTheDocument()
    const headings = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent)
    expect(headings).toEqual(['Overdue1', 'Tasks2', 'Routine', 'Habits due2', 'Events'])
    const overdue = screen.getByRole('region', { name: /Overdue/ })
    expect(within(overdue).getByText('Renew passport')).toBeInTheDocument()
    expect(within(overdue).getByText('High')).toBeInTheDocument() // icon + text, not colour alone
    const routine = screen.getByRole('region', { name: 'Routine' })
    expect(within(routine).getByText('From last night · Rest')).toBeInTheDocument()
    expect(within(routine).getByText(/^Until /)).toBeInTheDocument()
    expect(screen.getByText('Read 20 pages')).toBeInTheDocument()
    expect(screen.getAllByText(/Not done yet/).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Open habits' })).toHaveAttribute('href', '/habits')
    expect(within(screen.getByRole('region', { name: 'Events' })).getByText('Dentist')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Plan' })).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('says nothing is planned on an empty day and offers to add a task (US-071 AC3)', async () => {
    server.use(
      http.get('*/api/v1/planner/day', () =>
        HttpResponse.json({ data: { date: '2026-12-05', is_today: false, overdue: [], tasks: [], habits: { due_count: 0, items: [] }, blocks: [], events: [] } }),
      ),
    )
    renderRoute('/plan/day?date=2026-12-05')
    expect(await screen.findByText('Nothing planned.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add task' })).toBeInTheDocument()
  })

  it('says when tasks without a date fail to load instead of showing nothing (Phase 13)', async () => {
    server.use(
      http.get('*/api/v1/tasks', ({ request }) =>
        new URL(request.url).searchParams.get('view') === 'undated'
          ? HttpResponse.json({ error: { code: 'server_error', message: 'Something went wrong on our side.', request_id: 'req_1', fields: {} } }, { status: 500 })
          : HttpResponse.json(contractExample('/api/v1/tasks', 'get', '200')),
      ),
    )
    // The "No date" list only shows on today's page, so open the page without a date (today in the member's zone).
    renderRoute('/plan/day')
    expect(await screen.findByText("Tasks without a date didn't load")).toBeInTheDocument()
  })

  it('moves between days with the date in the address', async () => {
    const seen: string[] = []
    server.use(
      http.get('*/api/v1/planner/day', ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('date')!)
        return HttpResponse.json(day())
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/plan/day?date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Next day' }))
    await waitFor(() => expect(seen).toContain('2026-12-03'))
    expect(router.state.location.search).toBe('?date=2026-12-03')
  })

  it('ticks a repeating task and says when the next one is (FR-PLAN-005)', async () => {
    const { calls, push } = record()
    const next = { ...task(), id: '0193a0e2-0000-7000-8000-000000001499', due_date: '2026-12-09', recurrence: 'weekly' as const }
    server.use(
      http.post('*/api/v1/tasks/:id/complete', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...task(), status: 'done', completed_at: '2026-12-02T02:00:00Z', recurrence: null }, meta: { next_task: next } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/day?date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Call landlord, done', pressed: false }))
    expect(calls).toEqual([{ path: '/api/v1/tasks/0193a0e2-0000-7000-8000-000000001402/complete', method: 'POST', query: '', body: null }])
    expect(await screen.findByText(/Done\. The next one is on .*(Dec 9|9 Dec)/)).toBeInTheDocument()
  })

  it('adds a task with a time, priority, repeat and reminder, after checking the title (US-070)', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/tasks', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: task() }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/day?date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Add task' }))
    const dialog = await screen.findByRole('dialog', { name: 'New task' })
    expect(within(dialog).getByRole('checkbox', { name: 'Remind me at the due time' })).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Save task' }))
    expect(within(dialog).getByText('Give the task a title.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Title'), 'Pay rent')
    setValue(within(dialog).getByLabelText('Time (optional)'), '09:30')
    await user.click(within(dialog).getByRole('radio', { name: 'High' }))
    await user.click(within(dialog).getByRole('radio', { name: 'Every month' }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Remind me at the due time' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save task' }))
    expect(calls).toEqual([
      {
        path: '/api/v1/tasks',
        method: 'POST',
        query: '',
        body: { title: 'Pay rent', notes: null, due_date: '2026-12-02', due_time: '09:30', priority: 'high', recurrence: 'monthly', reminder: true },
      },
    ])
  })

  it('edits a routine block and turns on its start reminder (US-072, FR-NOT-002)', async () => {
    const { calls, push } = record()
    const deepWork = blocks().data[0]
    server.use(
      http.patch('*/api/v1/routine-blocks/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...deepWork, reminder: false } })
      }),
      http.put('*/api/v1/routine-blocks/:id/reminder', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...deepWork, reminder: true } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/day?date=2026-12-02')
    await user.click(await within(await screen.findByRole('region', { name: 'Routine' })).findByRole('button', { name: /Deep work/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit routine block' })
    await within(dialog).findByDisplayValue('Deep work')
    // The example block has a reminder; the server answers without one here, so the dialog puts it back.
    const end = within(dialog).getByLabelText('Ends')
    setValue(end, '09:00')
    await user.click(within(dialog).getByRole('button', { name: 'Save block' }))
    expect(within(dialog).getByText('The end time must differ from the start time.')).toBeInTheDocument()
    setValue(end, '11:30')
    await user.click(within(dialog).getByRole('button', { name: 'Saturday', pressed: false }))
    await user.click(within(dialog).getByRole('button', { name: 'Save block' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[0]).toMatchObject({
      method: 'PATCH',
      body: { name: 'Deep work', life_area: 'Work', start_time: '09:00', end_time: '11:30', weekdays: [1, 2, 3, 4, 5, 6], version: 1 },
    })
    expect(calls[1]).toMatchObject({ path: `/api/v1/routine-blocks/${deepWork.id}/reminder`, method: 'PUT', body: { enabled: true } })
  })
})

describe('Archived routine blocks (FR-PLAN-003)', () => {
  it('archives a block from its dialog', async () => {
    const { calls, push } = record()
    const deepWork = blocks().data[0]
    let archivedIt = false
    let release = () => {}
    const refetchHeld = new Promise<void>((r) => (release = r))
    server.use(
      http.post('*/api/v1/routine-blocks/:id/archive', async ({ request }) => {
        await push(request)
        archivedIt = true
        return HttpResponse.json({ data: { ...deepWork, archived_at: '2026-12-02T01:00:00Z' } })
      }),
      // As on the real API, the block leaves the active list the dialog reads from. The refetch is held open:
      // the toast and close must not wait for it (the open dialog loses its block when it lands).
      http.get('*/api/v1/routine-blocks', async () => {
        if (archivedIt) await refetchHeld
        return HttpResponse.json({ data: archivedIt ? blocks().data.slice(1) : blocks().data })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/day?date=2026-12-02')
    await user.click(await within(await screen.findByRole('region', { name: 'Routine' })).findByRole('button', { name: /Deep work/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit routine block' })
    await user.click(await within(dialog).findByRole('button', { name: 'Archive' }))
    expect(calls).toEqual([{ path: `/api/v1/routine-blocks/${deepWork.id}/archive`, method: 'POST', query: '', body: null }])
    expect(await screen.findByText('Routine block archived. Its reminder is paused.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    release()
  })

  it('lists archived blocks on request and restores one', async () => {
    const { calls, push } = record()
    const sleep = { ...blocks().data[1], archived_at: '2026-11-30T10:00:00Z' }
    server.use(
      http.get('*/api/v1/routine-blocks', ({ request }) => HttpResponse.json({ data: new URL(request.url).searchParams.get('archived') ? [sleep] : blocks().data })),
      http.post('*/api/v1/routine-blocks/:id/restore', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...sleep, archived_at: null } })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/plan/day?date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Show archived routine blocks' }))
    const archived = await screen.findByRole('region', { name: 'Archived routine blocks' })
    expect(await within(archived).findByText('Sleep')).toBeInTheDocument()
    expect(within(archived).getByText(/Every day/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
    await user.click(within(archived).getByRole('button', { name: 'Restore' }))
    expect(calls).toEqual([{ path: `/api/v1/routine-blocks/${sleep.id}/restore`, method: 'POST', query: '', body: null }])
    expect(await screen.findByText('Routine block restored')).toBeInTheDocument()
  })

  it('says when nothing is archived', async () => {
    server.use(http.get('*/api/v1/routine-blocks', ({ request }) => HttpResponse.json({ data: new URL(request.url).searchParams.get('archived') ? [] : blocks().data })))
    const user = userEvent.setup()
    renderRoute('/plan/day?date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Show archived routine blocks' }))
    expect(await screen.findByText(/Nothing archived/)).toBeInTheDocument()
  })
})

describe('Plan → Calendar (FR-PLAN-004)', () => {
  it('shows a week with routine blocks on their days, tasks and events', async () => {
    const { container } = renderRoute('/plan/calendar?view=week&date=2026-12-02')
    expect(await screen.findByRole('heading', { level: 1, name: /30 Nov|Nov 30/ })).toBeInTheDocument()
    const days = await screen.findAllByRole('listitem', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/ })
    expect(days).toHaveLength(7)
    expect(screen.getAllByText('Deep work')).toHaveLength(5)
    expect(within(days[0]).getByText('Renew passport')).toBeInTheDocument()
    expect(within(days[1]).getByText('Yoga')).toBeInTheDocument()
    expect(within(days[5]).getByText('Dinner with Sam')).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('asks which events to change when editing a repeating event, then changes only this one (US-073 AC1)', async () => {
    const { calls, push } = record()
    server.use(
      http.patch('*/api/v1/events/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json(series())
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/calendar?view=week&date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: /Event:.*Yoga/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit event' })
    const title = await within(dialog).findByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Yoga in the park')
    await user.click(within(dialog).getByRole('button', { name: 'Save event' }))
    expect(within(dialog).getByText('This event repeats. Change which events?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Change only this event' }))
    expect(calls).toEqual([
      {
        path: '/api/v1/events/0193a0e2-0000-7000-8000-000000001603',
        method: 'PATCH',
        query: '',
        body: {
          title: 'Yoga in the park',
          recurrence: 'weekly',
          recurrence_until: null,
          is_all_day: false,
          starts_at: '2026-12-01T10:00:00Z',
          ends_at: '2026-12-01T11:00:00Z',
          version: 1,
          scope: 'this',
          occurrence_date: '2026-12-01',
        },
      },
    ])
  })

  it('deletes this and following events of a series (US-073 AC2)', async () => {
    const { calls, push } = record()
    server.use(
      http.delete('*/api/v1/events/:id', async ({ request }) => {
        await push(request)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/calendar?view=week&date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: /Event:.*Yoga/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit event' })
    await user.click(await within(dialog).findByRole('button', { name: 'Delete…' }))
    await user.click(within(dialog).getByRole('button', { name: 'Delete this and following events' }))
    expect(calls).toEqual([{ path: '/api/v1/events/0193a0e2-0000-7000-8000-000000001603', method: 'DELETE', query: '?scope=following&occurrence_date=2026-12-01', body: null }])
  })

  it('creates a timed event from member-zone wall time (ADR-0006)', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/events', async ({ request }) => {
        await push(request)
        return HttpResponse.json(series(), { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/calendar?view=week&date=2026-12-02')
    await user.click(await screen.findByRole('button', { name: 'Add' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Event' }))
    const dialog = await screen.findByRole('dialog', { name: 'New event' })
    await user.type(within(dialog).getByLabelText('Title'), 'Late show')
    setValue(within(dialog).getByLabelText('Starts'), '22:00')
    setValue(within(dialog).getByLabelText('Ends'), '00:30')
    expect(within(dialog).getByText('Ends the next day.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save event' }))
    // Asia/Manila is UTC+8.
    expect(calls[0].body).toEqual({ title: 'Late show', recurrence: 'none', recurrence_until: null, is_all_day: false, starts_at: '2026-12-02T14:00:00Z', ends_at: '2026-12-02T16:30:00Z' })
  })

  it('shows a month grid with at most three items a day and a count of the rest', async () => {
    const busy = contractExample<{ data: { tasks: unknown[] } }>('/api/v1/calendar', 'get', '200')
    const many = Array.from({ length: 5 }, (_, i) => ({ ...task(), id: `0193a0e2-0000-7000-8000-00000000150${i}`, title: `Errand ${i + 1}`, due_date: '2026-12-10' }))
    server.use(http.get('*/api/v1/calendar', () => HttpResponse.json({ ...busy, data: { ...busy.data, from: '2026-11-30', to: '2027-01-10', tasks: many } })))
    const user = userEvent.setup()
    renderRoute('/plan/calendar?view=week&date=2026-12-02')
    await user.click(await screen.findByRole('radio', { name: 'Month' }))
    expect(await screen.findByRole('heading', { level: 1, name: /December 2026/ })).toBeInTheDocument()
    expect(await screen.findByText('+2 more')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /10.*5 planned/ })).toHaveAttribute('href', '/plan/day?date=2026-12-10')
  })
})
