import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { contractExample } from '@/test/contract'
import { server } from '@/test/server'
import { hoursAndMinutes } from './format'

type Report = { data: Record<string, unknown> }
const weekly = () => contractExample('/api/v1/reports/weekly', 'get', '200') as Report

describe('Insights (FR-RPT-001, US-120)', () => {
  it('shows the week exactly as the report states it, without scores or advice', async () => {
    const { container } = renderRoute('/insights?week=2026-11-23')
    expect(await screen.findByRole('heading', { level: 1, name: 'Your week' })).toBeInTheDocument()
    const habits = await screen.findByRole('region', { name: 'Habits' })
    expect(within(habits).getByText(/^10/)).toHaveTextContent('10 of 14')
    expect(within(habits).getByRole('img', { name: '10 of 14 habit days done, 71%' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Mood' })).getByText('3.4')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Average mood 3.4 on a scale of 1 to 5' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Sleep' })).getByText('7 h 10 min')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Water' })).getByText(/^4/)).toHaveTextContent('4 of 7')
    const spending = screen.getByRole('region', { name: 'Spending' })
    expect(within(spending).getByText('₱85.00')).toBeInTheDocument()
    expect(within(spending).getByRole('img', { name: 'Food: 70% of spending' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Journal' })).getByText('3')).toBeInTheDocument()
    expect(screen.getByText(/Nothing here is a score or advice/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\b(because|should|great job|well done)\b/i)
    expect(await axeViolations(container)).toEqual([])
  })

  it('leaves hidden areas out (US-120 AC2)', async () => {
    const body = weekly()
    server.use(http.get('*/api/v1/reports/weekly', () => HttpResponse.json({ data: { ...body.data, spending: null, mood: null } })))
    renderRoute('/insights')
    expect(await screen.findByRole('region', { name: 'Habits' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Spending' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Mood' })).not.toBeInTheDocument()
  })

  it('moves between weeks with the keys the server returns, and switches to months', async () => {
    const asked: string[] = []
    server.use(
      http.get('*/api/v1/reports/weekly', ({ request }) => {
        asked.push(new URL(request.url).search)
        return HttpResponse.json(weekly())
      }),
      http.get('*/api/v1/reports/monthly', ({ request }) => {
        asked.push(`month${new URL(request.url).search}`)
        return HttpResponse.json(contractExample('/api/v1/reports/monthly', 'get', '200'))
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/insights?week=2026-11-23')
    await user.click(await screen.findByRole('button', { name: /^Previous week/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?week=2026-11-16'))
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    await waitFor(() => expect(router.state.location.search).toBe('?week=2026-11-30'))

    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your month' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Month' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(asked.some((q) => q.startsWith('month?month='))).toBe(true))
    expect(asked).toContain('?week=2026-11-23')
  })

  it('says when the week is still in progress and offers no next week', async () => {
    const body = weekly()
    const period = body.data.period as Record<string, unknown>
    server.use(http.get('*/api/v1/reports/weekly', () => HttpResponse.json({ data: { ...body.data, period: { ...period, in_progress: true, next: null } } })))
    renderRoute('/insights')
    expect(await screen.findByText("So far. This week isn't over yet.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Next week hasn't started" })).toBeDisabled()
  })

  it('shows empty measures plainly', async () => {
    const body = weekly()
    server.use(
      http.get('*/api/v1/reports/weekly', () =>
        HttpResponse.json({
          data: { ...body.data, habits: { done: 0, expected: 0, percent: null, tracked: 0 }, mood: { checkins: 0, average: null }, sleep: { nights: 0, average_minutes: null } },
        }),
      ),
    )
    renderRoute('/insights')
    expect(await screen.findByText('No habit days were due.')).toBeInTheDocument()
    expect(screen.getByText('No mood check-ins.')).toBeInTheDocument()
    expect(screen.getByText('No sleep logged.')).toBeInTheDocument()
  })

  it('formats sleep minutes as hours and minutes', () => {
    expect(hoursAndMinutes(430)).toBe('7 h 10 min')
    expect(hoursAndMinutes(480)).toBe('8 h')
    expect(hoursAndMinutes(59)).toBe('0 h 59 min')
  })

  it('is reachable from the Today "Your week" card', async () => {
    renderRoute('/today')
    const card = await screen.findByRole('region', { name: 'Your week' })
    expect(within(card).getByRole('link', { name: 'See your week' })).toHaveAttribute('href', '/insights')
  })
})
