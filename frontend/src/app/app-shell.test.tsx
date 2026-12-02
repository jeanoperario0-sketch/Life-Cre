import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server, signedOut } from '@/test/server'
import type { Me } from '@/modules/auth/api'

function withMe(patch: Partial<Me>) {
  const body = contractExample<{ data: Me }>('/api/v1/me', 'get', '200')
  return http.get('*/api/v1/me', () => HttpResponse.json({ ...body, data: { ...body.data, ...patch } }))
}

describe('signed-in shell', () => {
  it('renders primary navigation in the approved order with the current page marked', async () => {
    renderRoute('/today')
    const rail = await screen.findByRole('navigation', { name: 'Main' })
    const links = within(within(rail).getByRole('list')).getAllByRole('link')
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Today', 'Self-care', 'Plan', 'Journal', 'Money', 'Insights'])
    // UX-D2 option a: Insights is not in the phone bottom bar.
    expect(within(rail).getByRole('link', { name: 'Insights' }).closest('li')).toHaveClass('hidden', 'sm:block')
    expect(within(rail).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  })

  it('renders real class names on nav links (regression: Slot stringified a function className)', async () => {
    renderRoute('/today')
    const rail = await screen.findByRole('navigation', { name: 'Main' })
    for (const link of within(within(rail).getByRole('list')).getAllByRole('link')) {
      const cls = link.getAttribute('class') ?? ''
      expect(cls).not.toMatch(/=>|isActive/)
      expect(cls).toContain('sm:flex-row')
    }
    expect(within(rail).getByRole('link', { name: 'Today' }).getAttribute('class')).toContain('sm:bg-sidebar-accent')
    expect(within(rail).getByRole('link', { name: 'Plan' })).not.toHaveAttribute('aria-current')
  })

  it('hides areas the member has hidden (FR-CORE-011)', async () => {
    server.use(withMe({ visible_modules: ['habits', 'journal'] }))
    renderRoute('/today')
    const rail = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(rail).queryByRole('link', { name: 'Money' })).not.toBeInTheDocument()
    expect(within(rail).queryByRole('link', { name: 'Self-care' })).not.toBeInTheDocument()
    expect(within(rail).getByRole('link', { name: 'Plan' })).toBeInTheDocument()
  })

  it('offers a skip link to the main content', async () => {
    renderRoute('/today')
    const skip = await screen.findByRole('link', { name: 'Skip to content' })
    expect(skip).toHaveAttribute('href', '#main')
    expect(document.getElementById('main')).toBeInTheDocument()
  })

  it('announces the unread count on the notifications button', async () => {
    renderRoute('/today')
    expect(await screen.findByRole('link', { name: 'Notifications, 1 unread' })).toHaveAttribute('href', '/notifications')
  })

  it('opens the account menu by keyboard and signs out through the API', async () => {
    let loggedOut = false
    server.use(
      http.post('*/api/v1/auth/logout', () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/today')
    const trigger = await screen.findByRole('button', { name: 'Account menu for Rin' })
    trigger.focus()
    await user.keyboard('{Enter}')
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Settings/ })).toBeInTheDocument()
    server.use(signedOut)
    await user.click(within(menu).getByRole('menuitem', { name: /Sign out/ }))
    await waitFor(() => expect(loggedOut).toBe(true))
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
  })

  it('redirects signed-out visitors to sign in and keeps the target (UI only; the API enforces access)', async () => {
    server.use(signedOut)
    const { router } = renderRoute('/notifications')
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    expect(router.state.location.search).toBe('?next=%2Fnotifications')
  })

  it('sends unverified accounts to the verify-email page', async () => {
    server.use(withMe({ email_verified: false, state: 'pending_verification' }))
    const { router } = renderRoute('/today')
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-email'))
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument()
  })

  it('opens Money as a built area (Phase 10), not an unavailable notice', async () => {
    renderRoute('/money')
    expect(await screen.findByRole('heading', { level: 1, name: 'Money' })).toBeInTheDocument()
    expect(screen.queryByRole('note', { name: /not available yet/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Add expense' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = renderRoute('/today')
    await screen.findByRole('heading', { name: 'Habits' })
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('notifications page', () => {
  it('lists notifications with generic text and marks all as read', async () => {
    let marked = false
    server.use(
      http.post('*/api/v1/notifications/read-all', () => {
        marked = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/notifications')
    expect(await screen.findByText('Time for your evening habits')).toBeInTheDocument()
    expect(screen.getByText('New sign-in to your account')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => expect(marked).toBe(true))
  })

  it('switches to unread with the keyboard and asks the API for unread only', async () => {
    let filter: string | null = null
    server.use(
      http.get('*/api/v1/notifications', ({ request }) => {
        filter = new URL(request.url).searchParams.get('filter')
        return HttpResponse.json({ data: [], meta: { next_cursor: null, per_page: 25 } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/notifications')
    const allTab = await screen.findByRole('tab', { name: 'All' })
    allTab.focus()
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Unread' })).toHaveAttribute('aria-selected', 'true'))
    expect(await screen.findByText('No unread notifications')).toBeInTheDocument()
    expect(filter).toBe('unread')
  })
})
