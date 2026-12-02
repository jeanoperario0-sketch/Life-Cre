import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'
import type { Goal } from './api'

const goal = () => contractExample<{ data: Goal }>('/api/v1/goals/{id}', 'get', '200').data
const GOAL = '/plan/goals/0193a0e2-0000-7000-8000-000000001701'

function record() {
  const calls: { path: string; method: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const text = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text()
    calls.push({ path: new URL(request.url).pathname, method: request.method, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

describe('Goals list (FR-GOAL-001, 002)', () => {
  it('lists active goals with server-computed progress', async () => {
    const { container } = renderRoute('/plan/goals')
    expect(await screen.findByRole('link', { name: 'Run a 10k' })).toHaveAttribute('href', GOAL)
    expect(screen.getByRole('progressbar', { name: 'Run a 10k progress' })).toHaveAttribute('aria-valuetext', '1 of 4 milestones, 25%')
    expect(screen.getByRole('progressbar', { name: 'Read 12 books progress' })).toHaveAttribute('aria-valuetext', '9 of 12 books, 75%')
    expect(screen.getByRole('radio', { name: 'Active' })).toHaveAttribute('aria-checked', 'true')
    expect(await axeViolations(container)).toEqual([])
  })

  it('asks for a status and invites a first goal when there are none', async () => {
    const statuses: string[] = []
    server.use(
      http.get('*/api/v1/goals', ({ request }) => {
        statuses.push(new URL(request.url).searchParams.get('status')!)
        return HttpResponse.json({ data: [] })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/goals')
    expect(await screen.findByText('No goals yet')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Completed' }))
    expect(await screen.findByText('No completed goals.')).toBeInTheDocument()
    expect(statuses).toEqual(['active', 'completed'])
  })

  it('creates a numeric goal after checking target and unit (US-060)', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/goals', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: goal() }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/plan/goals')
    await user.click(await screen.findByRole('button', { name: 'New goal' }))
    const dialog = await screen.findByRole('dialog', { name: 'New goal' })
    await user.type(within(dialog).getByLabelText('Title'), 'Read 12 books')
    await user.click(within(dialog).getByRole('radio', { name: 'A number' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save goal' }))
    expect(within(dialog).getByText('Set a target greater than 0, like 10.')).toBeInTheDocument()
    expect(within(dialog).getByText('Add a unit, like km or books.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Target'), '12')
    await user.type(within(dialog).getByLabelText('Unit'), 'books')
    await user.click(within(dialog).getByRole('button', { name: 'Save goal' }))
    expect(calls).toEqual([
      {
        path: '/api/v1/goals',
        method: 'POST',
        body: { title: 'Read 12 books', description: null, life_area: null, target_date: null, target_value: 12, unit: 'books', current_value: 0, progress_method: 'numeric' },
      },
    ])
    await waitFor(() => expect(router.state.location.pathname).toBe(GOAL))
  })

  it('creates a milestone goal with its first milestones', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/goals', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: goal() }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/plan/goals')
    await user.click(await screen.findByRole('button', { name: 'New goal' }))
    const dialog = await screen.findByRole('dialog', { name: 'New goal' })
    await user.type(within(dialog).getByLabelText('Title'), 'Run a 10k')
    await user.type(within(dialog).getByLabelText('Milestones (optional)'), 'Run 3 km{enter}{enter}Run 5 km')
    await user.click(within(dialog).getByRole('button', { name: 'Save goal' }))
    expect(calls[0].body).toMatchObject({ progress_method: 'milestones', milestones: ['Run 3 km', 'Run 5 km'] })
  })
})

describe('One goal (US-060..062)', () => {
  it('shows progress, milestones and linked habits and tasks', async () => {
    const { container } = renderRoute(GOAL)
    expect(await screen.findByRole('heading', { level: 1, name: 'Run a 10k' })).toBeInTheDocument()
    const milestones = screen.getByRole('region', { name: 'Milestones' })
    expect(within(milestones).getByRole('button', { name: 'Run 3 km, done', pressed: true })).toBeInTheDocument()
    expect(within(milestones).getByRole('button', { name: 'Move Run 3 km up' })).toBeDisabled()
    const links = screen.getByRole('region', { name: 'Habits and tasks for this goal' })
    expect(within(links).getByText('Morning stretch')).toBeInTheDocument()
    expect(within(links).getByText(/60% of planned days in the last 30/)).toBeInTheDocument()
    expect(within(links).getByText('Buy running shoes')).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('checks off, adds and reorders milestones', async () => {
    const { calls, push } = record()
    const answer = async ({ request }: { request: Request }) => {
      await push(request)
      return HttpResponse.json({ data: goal() }, { status: request.method === 'POST' ? 201 : 200 })
    }
    server.use(http.put('*/api/v1/goal-milestones/:id/done', answer), http.post('*/api/v1/goals/:id/milestones', answer), http.put('*/api/v1/goals/:id/milestone-order', answer))
    const user = userEvent.setup()
    renderRoute(GOAL)
    await user.click(await screen.findByRole('button', { name: 'Run 5 km, done', pressed: false }))
    await user.type(screen.getByLabelText('New milestone'), 'Run 12 km')
    await user.click(screen.getByRole('button', { name: 'Add milestone' }))
    await user.click(screen.getByRole('button', { name: 'Move Run 10 km up' }))
    await waitFor(() => expect(calls).toHaveLength(3))
    expect(calls).toEqual([
      { path: '/api/v1/goal-milestones/0193a0e2-0000-7000-8000-000000001712/done', method: 'PUT', body: null },
      { path: '/api/v1/goals/0193a0e2-0000-7000-8000-000000001701/milestones', method: 'POST', body: { title: 'Run 12 km' } },
      {
        path: '/api/v1/goals/0193a0e2-0000-7000-8000-000000001701/milestone-order',
        method: 'PUT',
        body: { milestone_ids: ['0193a0e2-0000-7000-8000-000000001711', '0193a0e2-0000-7000-8000-000000001712', '0193a0e2-0000-7000-8000-000000001714', '0193a0e2-0000-7000-8000-000000001713'] },
      },
    ])
  })

  it('links one of your tasks and unlinks a habit (US-061)', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/goals/:id/links', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: goal() }, { status: 201 })
      }),
      http.delete('*/api/v1/goal-links/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: goal() })
      }),
    )
    const user = userEvent.setup()
    renderRoute(GOAL)
    const picker = await screen.findByLabelText('Link a task')
    await within(picker).findByRole('option', { name: 'Call landlord' })
    await user.selectOptions(picker, 'Call landlord')
    await user.click(within(picker.parentElement!).getByRole('button', { name: 'Link' }))
    await user.click(screen.getByRole('button', { name: 'Unlink Morning stretch' }))
    expect(calls).toEqual([
      { path: '/api/v1/goals/0193a0e2-0000-7000-8000-000000001701/links', method: 'POST', body: { task_id: '0193a0e2-0000-7000-8000-000000001402' } },
      { path: '/api/v1/goal-links/0193a0e2-0000-7000-8000-000000001721', method: 'DELETE', body: null },
    ])
  })

  it('marks the goal completed and can make it active again (US-062)', async () => {
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/goals/:id/status', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...goal(), status: 'completed', completed_at: '2026-12-02T02:00:00Z' } })
      }),
      http.get('*/api/v1/goals/:id', () => HttpResponse.json({ data: calls.length ? { ...goal(), status: 'completed', completed_at: '2026-12-02T02:00:00Z' } : goal() })),
    )
    const user = userEvent.setup()
    renderRoute(GOAL)
    await user.click(await screen.findByRole('button', { name: 'Mark as completed' }))
    expect(calls).toEqual([{ path: '/api/v1/goals/0193a0e2-0000-7000-8000-000000001701/status', method: 'PUT', body: { status: 'completed' } }])
    expect(await screen.findByRole('heading', { name: 'Status: Completed' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make active again' })).toBeInTheDocument()
  })

  it('updates progress on a numeric goal', async () => {
    const numeric = contractExample<{ data: Goal[] }>('/api/v1/goals', 'get', '200').data[1]
    const { calls, push } = record()
    server.use(
      http.get('*/api/v1/goals/:id', () => HttpResponse.json({ data: { ...numeric, milestones: [], links: { habits: [], tasks: [] } } })),
      http.patch('*/api/v1/goals/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...numeric, current_value: 10, milestones: [], links: { habits: [], tasks: [] } } })
      }),
    )
    const user = userEvent.setup()
    renderRoute(`/plan/goals/${numeric.id}`)
    const input = await screen.findByLabelText('books so far')
    await user.clear(input)
    await user.type(input, '10')
    await user.click(screen.getByRole('button', { name: 'Update progress' }))
    expect(calls[0].body).toMatchObject({ current_value: 10, target_value: 12, unit: 'books', version: 5 })
  })
})
