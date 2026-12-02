import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { contractExample } from '@/test/contract'
import { server } from '@/test/server'

type Pref = { category: string; channel: string; enabled: boolean; locked: boolean }
const matrix = () => (contractExample('/api/v1/me/notification-preferences', 'get', '200') as { data: Pref[] }).data

describe('Settings → Notifications (FR-NOT-003, US-112)', () => {
  it('lists the built categories with their in-app state and the locked emails', async () => {
    const { container } = renderRoute('/settings/notifications')
    expect(await screen.findByRole('switch', { name: 'Habit reminders in the app' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Weekly summary in the app' })).toHaveAttribute('aria-checked', 'false')
    // US-112 AC2: the security email cannot be turned off, and says so.
    expect(screen.getByText("Email: always on. Security emails can't be turned off.")).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /Data export ready/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Journal prompt/i)).not.toBeInTheDocument()
    expect(screen.getByText(/never show what you wrote, how you feel, or amounts/)).toBeInTheDocument()
    expect(screen.getByText(/Reminder emails and push notifications aren't available yet/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('turns the weekly summary on with one request (US-112 AC1)', async () => {
    let sent: unknown = null
    server.use(
      http.put('*/api/v1/me/notification-preferences', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ data: matrix().map((p) => (p.category === 'weekly_summary' && p.channel === 'in_app' ? { ...p, enabled: true } : p)) })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/notifications')
    const toggle = await screen.findByRole('switch', { name: 'Weekly summary in the app' })
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    expect(sent).toEqual({ preferences: [{ category: 'weekly_summary', channel: 'in_app', enabled: true }] })
  })

  it('saves quiet hours that cross midnight (US-112 AC3) and sends the version', async () => {
    let sent: unknown = null
    server.use(
      http.get('*/api/v1/me/quiet-hours', () => HttpResponse.json({ data: { start: null, end: null, version: 0 } })),
      http.put('*/api/v1/me/quiet-hours', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ data: { start: '22:00', end: '07:00', version: 1 } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/notifications')
    expect(await screen.findByText('Quiet hours are off.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Start'), '22:00')
    await user.type(screen.getByLabelText('End'), '07:00')
    expect(screen.getByText(/the next morning\.$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save quiet hours' }))
    await waitFor(() => expect(sent).toEqual({ start: '22:00', end: '07:00', version: 0 }))
  })

  it('refuses equal start and end before sending', async () => {
    let calls = 0
    server.use(
      http.put('*/api/v1/me/quiet-hours', () => {
        calls++
        return HttpResponse.json({ data: { start: '22:00', end: '22:00', version: 3 } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/notifications')
    const start = await screen.findByLabelText('Start')
    await waitFor(() => expect(start).toHaveValue('22:00'))
    await user.clear(screen.getByLabelText('End'))
    await user.type(screen.getByLabelText('End'), '22:00')
    await user.click(screen.getByRole('button', { name: 'Save quiet hours' }))
    expect(await screen.findByText('Quiet hours must end at a different time than they start.')).toBeInTheDocument()
    expect(calls).toBe(0)
  })

  it('explains a change made on another device', async () => {
    server.use(
      http.put('*/api/v1/me/quiet-hours', () =>
        HttpResponse.json({ error: { code: 'version_conflict', message: 'This changed on another device.' } }, { status: 409 }),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/settings/notifications')
    await waitFor(async () => expect(await screen.findByLabelText('Start')).toHaveValue('22:00'))
    await user.click(screen.getByRole('button', { name: 'Save quiet hours' }))
    expect(await screen.findByText(/Quiet hours changed on another device/)).toBeInTheDocument()
  })

  it('opens from the Settings list; unbuilt sections say so', async () => {
    const user = userEvent.setup()
    const { router } = renderRoute('/settings')
    await user.click(await screen.findByRole('link', { name: /quiet hours/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/notifications'))
    renderRoute('/settings/privacy')
    expect(await screen.findByText("This section isn't built yet")).toBeInTheDocument()
  })
})

describe('notification text', () => {
  it('shows the weekly summary notification as generic text', async () => {
    server.use(
      http.get('*/api/v1/notifications', () =>
        HttpResponse.json({
          data: [
            { id: '0193a0e2-0000-7000-8000-000000000299', category: 'weekly_summary', message_key: 'weekly_summary.ready', data: { week: '2026-11-23', link: '/insights?week=2026-11-23' }, read_at: null, created_at: '2026-11-30T00:00:00Z' },
          ],
          meta: { next_cursor: null, per_page: 25 },
        }),
      ),
    )
    renderRoute('/notifications')
    expect(await screen.findByText('Your weekly summary is ready')).toBeInTheDocument()
  })
})
