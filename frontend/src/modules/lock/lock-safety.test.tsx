import { describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { QueryClient } from '@tanstack/react-query'
import { renderRoute } from '@/test/render'
import { empty, json, meExample, stubTransport } from '@/test/local'
import type { LocalResponse } from '@/local/errors'
import { createQueryClient, LOCK_QUERY_KEY } from '@/services/query-client'
import { ApiError } from '@/services/api-client'

/* Fix round 1: focus on auto-lock, no PIN left in memory, every lock clears data, no fail-open lock, no stuck setup. */

const failure: LocalResponse = { status: 500, json: { error: { code: 'local_error', message: 'Something went wrong on this device. Try again.' } } }

const unlockedRoutes = () => ({
  'GET /local/lock': () => json({ state: 'unlocked', auto_lock_minutes: 5 }),
  'GET /me': () => json(meExample()),
  'GET /notifications/unread-count': () => json({ count: 0 }),
})

const variablesIn = (client: QueryClient) => JSON.stringify(client.getMutationCache().getAll().map((m) => m.state.variables ?? null))

describe('Settings → Security copy (spec §3)', () => {
  it('says plainly what the lock protects against and that a longer PIN is stronger', async () => {
    stubTransport(unlockedRoutes())
    renderRoute('/settings/security')
    const pin = await screen.findByRole('region', { name: 'PIN' })
    expect(
      within(pin).getByText(
        "The lock stops someone using Life OS on this device. Someone who copies the device's storage could guess a short PIN, so a longer PIN is stronger.",
      ),
    ).toBeInTheDocument()
  })
})

describe('auto-lock choice by keyboard', () => {
  it('keeps focus on the chosen radio and keeps it checked while the save is pending', async () => {
    let release: (() => void) | undefined
    let minutes = 5
    const { calls } = stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json({ state: 'unlocked', auto_lock_minutes: minutes }),
      'PUT /local/settings/auto-lock': (body) =>
        new Promise<LocalResponse>((resolve) => {
          release = () => {
            minutes = (body as { minutes: number }).minutes
            resolve(empty())
          }
        }),
    })
    const user = userEvent.setup()
    renderRoute('/settings/security')
    const five = await screen.findByRole('radio', { name: '5 minutes' })
    five.focus()
    await user.keyboard('{ArrowRight}')
    const fifteen = screen.getByRole('radio', { name: '15 minutes' })
    await waitFor(() => expect(calls.some((c) => c.key === 'PUT /local/settings/auto-lock')).toBe(true))
    expect(fifteen).toBeChecked()
    expect(fifteen).toHaveFocus()
    expect(fifteen).toBeEnabled()
    await act(async () => release?.())
    expect(await screen.findByText('Auto-lock set to 15 minutes')).toBeInTheDocument()
    expect(fifteen).toBeChecked()
  })

  it('goes back to the saved choice when the save fails', async () => {
    stubTransport({ ...unlockedRoutes(), 'PUT /local/settings/auto-lock': () => failure })
    const user = userEvent.setup()
    renderRoute('/settings/security')
    await user.click(await screen.findByRole('radio', { name: '30 minutes' }))
    expect(await screen.findByText('Something went wrong on this device. Try again.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '5 minutes' })).toBeChecked()
  })
})

describe('no PIN kept in memory', () => {
  it('drops the unlock PIN from the mutation cache after unlocking', async () => {
    let state = 'locked'
    stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
      'POST /local/lock/unlock': () => {
        state = 'unlocked'
        return json({ state: 'unlocked', auto_lock_minutes: 5 })
      },
    })
    const user = userEvent.setup()
    const { router, queryClient } = renderRoute('/unlock')
    await user.type(await screen.findByLabelText('PIN'), '13572468')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/today'))
    await waitFor(() => expect(variablesIn(queryClient)).not.toContain('13572468'))
  })

  it('drops a wrong PIN while the unlock page stays open', async () => {
    stubTransport({
      'GET /local/lock': () => json({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }),
      'POST /local/lock/unlock': () => json({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }),
    })
    const user = userEvent.setup()
    const { queryClient } = renderRoute('/unlock')
    await user.type(await screen.findByLabelText('PIN'), '97531086')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText("That PIN isn't right.")).toBeInTheDocument()
    await waitFor(() => expect(variablesIn(queryClient)).not.toContain('97531086'))
  })

  it('drops the setup PIN after setting up', async () => {
    let state = 'no_pin'
    stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
      'POST /local/lock/setup': () => {
        state = 'locked'
        return empty()
      },
      'POST /local/lock/unlock': () => {
        state = 'unlocked'
        return json({ state: 'unlocked', auto_lock_minutes: 5 })
      },
    })
    const user = userEvent.setup()
    const { router, queryClient } = renderRoute('/setup')
    await user.type(await screen.findByLabelText('PIN'), '86420975')
    await user.type(screen.getByLabelText('Confirm PIN'), '86420975')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/today'))
    await waitFor(() => expect(variablesIn(queryClient)).not.toContain('86420975'))
  })

  it('drops both PINs after a PIN change, while the page stays open', async () => {
    stubTransport({ ...unlockedRoutes(), 'POST /local/lock/change': () => empty() })
    const user = userEvent.setup()
    const { queryClient } = renderRoute('/settings/security')
    await user.type(await screen.findByLabelText('Current PIN'), '11223344')
    await user.type(screen.getByLabelText('New PIN'), '55667788')
    await user.type(screen.getByLabelText('Confirm new PIN'), '55667788')
    await user.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(await screen.findByText('PIN changed')).toBeInTheDocument()
    await waitFor(() => {
      expect(variablesIn(queryClient)).not.toContain('11223344')
      expect(variablesIn(queryClient)).not.toContain('55667788')
    })
  })
})

describe('every lock clears cached data', () => {
  it('a 423 from any query clears member data and re-reads the lock status', async () => {
    const client = createQueryClient()
    client.setQueryData(LOCK_QUERY_KEY, { state: 'unlocked', auto_lock_minutes: 5 })
    client.setQueryData(['journal-entries'], ['a private entry'])
    await client
      .fetchQuery({
        queryKey: ['me'],
        queryFn: () => {
          throw new ApiError({ status: 423, code: 'locked', message: 'Life OS is locked.' })
        },
      })
      .catch(() => undefined)
    expect(client.getQueryData(['journal-entries'])).toBeUndefined()
    expect(client.getQueryState(LOCK_QUERY_KEY)?.isInvalidated).toBe(true)
  })

  it('clears cached data when the lock status turns locked without the app asking (worker restart)', async () => {
    let state = 'unlocked'
    stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
    })
    const { router, queryClient } = renderRoute('/today')
    await screen.findByRole('navigation', { name: 'Main' })
    queryClient.setQueryData(['journal-entries'], ['a private entry'])
    state = 'locked'
    await act(() => queryClient.invalidateQueries({ queryKey: LOCK_QUERY_KEY }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    expect(queryClient.getQueryData(['journal-entries'])).toBeUndefined()
    expect(queryClient.getQueryData(['me'])).toBeUndefined()
  })
})

describe('a failed lock request does not fail open', () => {
  it('retries once, then says it could not lock and stays, keeping the screen as it was', async () => {
    const { calls } = stubTransport({ ...unlockedRoutes(), 'POST /local/lock/lock': () => failure })
    const user = userEvent.setup()
    const { router, queryClient } = renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Lock' }))
    expect(await screen.findByText("Couldn't lock Life OS. Try again.")).toBeInTheDocument()
    expect(calls.filter((c) => c.key === 'POST /local/lock/lock')).toHaveLength(2)
    expect(router.state.location.pathname).toBe('/today')
    expect(queryClient.getQueryData(['me'])).toBeDefined()
  })

  it('treats 423 on lock as locked', async () => {
    stubTransport({
      ...unlockedRoutes(),
      'POST /local/lock/lock': () => ({ status: 423, json: { error: { code: 'locked', message: 'Life OS is locked.' } } }),
    })
    const user = userEvent.setup()
    const { router } = renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Lock' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
  })
})

describe('setup cannot get stuck', () => {
  it('moves on to unlock when setup worked but the unlock after it failed', async () => {
    let state = 'no_pin'
    const { calls } = stubTransport({
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
      'POST /local/lock/setup': () => {
        state = 'locked'
        return empty()
      },
      'POST /local/lock/unlock': () => failure,
    })
    const user = userEvent.setup()
    const { router } = renderRoute('/setup')
    await user.type(await screen.findByLabelText('PIN'), '123456')
    await user.type(screen.getByLabelText('Confirm PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    expect(calls.filter((c) => c.key === 'GET /local/lock').length).toBeGreaterThan(1)
  })

  it('moves on to unlock when setup answers 409 already_set_up', async () => {
    let state = 'no_pin'
    stubTransport({
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
      'POST /local/lock/setup': () => {
        state = 'locked'
        return { status: 409, json: { error: { code: 'already_set_up', message: 'Life OS is already set up on this device.' } } }
      },
    })
    const user = userEvent.setup()
    const { router } = renderRoute('/setup')
    await user.type(await screen.findByLabelText('PIN'), '123456')
    await user.type(screen.getByLabelText('Confirm PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
  })
})

describe('profile during the lock transition', () => {
  it('pages keep their profile when the cached profile is dropped under them', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { queryClient } = renderRoute('/today')
      await screen.findByRole('heading', { level: 1 })
      await act(async () => {
        queryClient.removeQueries({ queryKey: ['me'] })
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      })
      await new Promise((r) => setTimeout(r, 50))
      expect(screen.queryByText(/Unexpected Application Error/)).not.toBeInTheDocument()
      expect(errors.mock.calls.flat().join(' ')).not.toContain('useMember used outside')
    } finally {
      errors.mockRestore()
    }
  })

  it('locks from the menu without any page throwing on the way to unlock', async () => {
    let state = 'unlocked'
    stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'locked' ? { state, retry_after_seconds: 0, auto_lock_minutes: 5 } : { state, auto_lock_minutes: 5 }),
      'POST /local/lock/lock': () => {
        state = 'locked'
        return empty()
      },
    })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const user = userEvent.setup()
      const { router } = renderRoute('/money')
      await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
      await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Lock' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
      expect(await screen.findByRole('heading', { level: 1, name: 'Unlock Life OS' })).toBeInTheDocument()
      expect(screen.queryByText(/Unexpected Application Error/)).not.toBeInTheDocument()
      expect(errors.mock.calls.flat().join(' ')).not.toContain('useMember used outside')
    } finally {
      errors.mockRestore()
    }
  })
})

