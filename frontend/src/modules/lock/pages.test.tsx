import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { MutationObserver } from '@tanstack/react-query'
import { toast } from 'sonner'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { empty, json, meExample, stubLocalClient, stubTransport } from '@/test/local'
import { setLocalClient } from '@/local/client'
import { createQueryClient, LOCK_QUERY_KEY } from '@/services/query-client'
import { ApiError } from '@/services/api-client'
import { defaultCurrency } from './currency'

const unlockedRoutes = () => ({
  'GET /local/lock': () => json({ state: 'unlocked', auto_lock_minutes: 5 }),
  'GET /me': () => json(meExample()),
  'GET /notifications/unread-count': () => json({ count: 0 }),
})

afterEach(() => {
  vi.useRealTimers()
})

describe('setup', () => {
  const noPin = () => ({ 'GET /local/lock': () => json({ state: 'no_pin', auto_lock_minutes: 5 }) })

  it('says what a forgotten PIN means', async () => {
    stubTransport(noPin())
    const { container } = renderRoute('/setup')
    expect(await screen.findByRole('heading', { level: 1, name: 'Set up Life OS' })).toBeInTheDocument()
    expect(
      screen.getByText("If you forget this PIN, your journal can't be recovered by anyone. You can erase everything and start again."),
    ).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('rejects a 5-digit PIN and mismatched PINs with field errors, without calling setup', async () => {
    const { calls } = stubTransport(noPin())
    const user = userEvent.setup()
    renderRoute('/setup')
    const pin = await screen.findByLabelText('PIN')
    const confirm = screen.getByLabelText('Confirm PIN')
    await user.type(pin, '12345')
    await user.type(confirm, '12345')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    expect(await screen.findByText('Use 6 to 12 digits.')).toBeInTheDocument()
    expect(pin).toHaveAttribute('aria-invalid', 'true')

    await user.clear(pin)
    await user.type(pin, '123456')
    await user.clear(confirm)
    await user.type(confirm, '654321')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    expect(await screen.findByText("The PINs don't match.")).toBeInTheDocument()
    expect(confirm).toHaveAttribute('aria-invalid', 'true')
    expect(calls.some((c) => c.key === 'POST /local/lock/setup')).toBe(false)
  })

  it('sets up, unlocks with the same PIN and opens Today', async () => {
    let state = 'no_pin'
    const { calls } = stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json({ state, auto_lock_minutes: 5 }),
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
    const { router } = renderRoute('/setup')
    await user.type(await screen.findByLabelText('Your name (optional)'), 'Sam')
    await user.selectOptions(screen.getByLabelText('Currency'), 'JPY')
    await user.type(screen.getByLabelText('PIN'), '24681357')
    await user.type(screen.getByLabelText('Confirm PIN'), '24681357')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/today'))
    expect(calls.find((c) => c.key === 'POST /local/lock/setup')?.body).toEqual({ pin: '24681357', display_name: 'Sam', currency: 'JPY' })
    expect(calls.find((c) => c.key === 'POST /local/lock/unlock')?.body).toEqual({ pin: '24681357' })
  })

  it('sends an empty name as "You"', async () => {
    const { calls } = stubTransport({
      ...noPin(),
      'POST /local/lock/setup': () => empty(),
      'POST /local/lock/unlock': () => json({ state: 'unlocked', auto_lock_minutes: 5 }),
    })
    const user = userEvent.setup()
    renderRoute('/setup')
    await user.type(await screen.findByLabelText('PIN'), '123456')
    await user.type(screen.getByLabelText('Confirm PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Set up Life OS' }))
    await waitFor(() => expect(calls.find((c) => c.key === 'POST /local/lock/setup')?.body).toMatchObject({ display_name: 'You' }))
  })

  it('sends an already set-up device to unlock', async () => {
    stubTransport({ 'GET /local/lock': () => json({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }) })
    const { router } = renderRoute('/setup')
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
  })
})

describe('default currency', () => {
  it('maps the device region to a currency, with USD as the fallback', () => {
    expect(defaultCurrency('en-PH')).toBe('PHP')
    expect(defaultCurrency('fil')).toBe('PHP')
    expect(defaultCurrency('en-US')).toBe('USD')
    expect(defaultCurrency('en-GB')).toBe('GBP')
    expect(defaultCurrency('de-DE')).toBe('EUR')
    expect(defaultCurrency('fr')).toBe('EUR')
    expect(defaultCurrency('ja')).toBe('JPY')
    expect(defaultCurrency('hi-IN')).toBe('INR')
    expect(defaultCurrency('en-AU')).toBe('AUD')
    expect(defaultCurrency('en-CA')).toBe('CAD')
    expect(defaultCurrency('en-SG')).toBe('SGD')
    expect(defaultCurrency('ar-EG')).toBe('USD')
    expect(defaultCurrency('not a locale!')).toBe('USD')
  })
})

describe('unlock', () => {
  const locked = (retry = 0) => ({ 'GET /local/lock': () => json({ state: 'locked', retry_after_seconds: retry, auto_lock_minutes: 5 }) })

  it('asks for the PIN with a numeric keypad and no autofill', async () => {
    stubTransport(locked())
    const { container } = renderRoute('/unlock')
    const pin = await screen.findByLabelText('PIN')
    expect(pin).toHaveAttribute('inputmode', 'numeric')
    expect(pin).toHaveAttribute('autocomplete', 'off')
    expect(await axeViolations(container)).toEqual([])
  })

  it('shows the countdown while a delay runs and blocks the attempt', async () => {
    stubTransport(locked(30))
    renderRoute('/unlock')
    expect(await screen.findByText('Try again in 0:30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled()
  })

  it('says a wrong PIN is wrong, then opens the page it was sent from', async () => {
    let tries = 0
    stubTransport({
      ...unlockedRoutes(),
      ...locked(),
      'POST /local/lock/unlock': () => {
        tries++
        return json(tries === 1 ? { state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 } : { state: 'unlocked', auto_lock_minutes: 5 })
      },
    })
    const user = userEvent.setup()
    const { router } = renderRoute('/unlock?next=%2Fsettings')
    await user.type(await screen.findByLabelText('PIN'), '000000')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText("That PIN isn't right.")).toBeInTheDocument()
    await user.clear(screen.getByLabelText('PIN'))
    await user.type(screen.getByLabelText('PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))
  })

  it('starts the countdown when a wrong PIN starts a delay', async () => {
    stubTransport({
      ...locked(),
      'POST /local/lock/unlock': () => json({ state: 'locked', retry_after_seconds: 60, auto_lock_minutes: 5 }),
    })
    const user = userEvent.setup()
    renderRoute('/unlock')
    await user.type(await screen.findByLabelText('PIN'), '000000')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByText('Try again in 1:00')).toBeInTheDocument()
    // Screen readers hear the same wording as the worker's own messages: "1 minute", never "1 minutes".
    expect(screen.getByText('Wait 1 minute, then try again.')).toBeInTheDocument()
  })

  it('says the wait in plain words to screen readers: seconds, one minute, minutes', async () => {
    for (const [seconds, words] of [[30, '30 seconds'], [120, '2 minutes'], [900, '15 minutes']] as const) {
      stubTransport(locked(seconds))
      const { unmount } = renderRoute('/unlock')
      expect(await screen.findByText(`Wait ${words}, then try again.`)).toBeInTheDocument()
      unmount()
    }
  })

  it('explains a forgotten PIN and links to Erase', async () => {
    stubTransport(locked())
    const user = userEvent.setup()
    renderRoute('/unlock')
    await user.click(await screen.findByText('Forgot your PIN?'))
    expect(screen.getByText(/your journal can't be recovered by anyone/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Erase and start again' })).toHaveAttribute('href', '/erase')
  })

  it('opens the Erase page while locked', async () => {
    stubTransport(locked())
    renderRoute('/erase')
    expect(await screen.findByRole('heading', { level: 1, name: 'Erase Life OS' })).toBeInTheDocument()
    expect(screen.getByLabelText('Type ERASE to confirm')).toBeInTheDocument()
  })
})

describe('RequireUnlocked', () => {
  afterEach(() => setLocalClient(stubLocalClient()))

  it('sends a device with no PIN to setup', async () => {
    stubTransport({ 'GET /local/lock': () => json({ state: 'no_pin', auto_lock_minutes: 5 }) })
    const { router } = renderRoute('/today')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
  })

  it('sends a locked device to unlock and keeps the target', async () => {
    stubTransport({ 'GET /local/lock': () => json({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }) })
    const { router } = renderRoute('/notifications')
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    expect(router.state.location.search).toBe('?next=%2Fnotifications')
  })

  it('says Life OS is open in another tab, and Retry asks the worker again', async () => {
    const client = stubLocalClient({ kind: 'busy' })
    setLocalClient(client)
    const { calls } = stubTransport(unlockedRoutes())
    const user = userEvent.setup()
    renderRoute('/today')
    expect(await screen.findByRole('heading', { name: 'Life OS is open in another tab or window' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(client.retries).toBe(1)
    expect(calls).toEqual([])
  })

  it('shows the failure message when the data cannot open', async () => {
    setLocalClient(stubLocalClient({ kind: 'failed', message: "Life OS can't open its data on this device." }))
    stubTransport(unlockedRoutes())
    renderRoute('/today')
    expect(await screen.findByText("Life OS can't open its data on this device.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('waits while the worker starts', async () => {
    setLocalClient(stubLocalClient({ kind: 'starting' }))
    stubTransport(unlockedRoutes())
    renderRoute('/today')
    expect(await screen.findByText('Opening Life OS…')).toBeInTheDocument()
  })

  it('tells the member once when an update was rolled back', async () => {
    setLocalClient(stubLocalClient({ kind: 'ready', setup: true, migration: { status: 'restored', from: 1, error: 'x' } }))
    stubTransport(unlockedRoutes())
    const notice = "An update couldn't finish, so Life OS went back to your data from before the update."
    const first = renderRoute('/today')
    expect(await screen.findByText(notice)).toBeInTheDocument()
    first.unmount()
    act(() => void toast.dismiss()) // sonner keeps toasts in a global store; a second notice would be a new one
    renderRoute('/today')
    await screen.findByRole('navigation', { name: 'Main' })
    expect(screen.queryByText(notice)).not.toBeInTheDocument()
  })
})

describe('lock and auto-lock', () => {
  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })

  const hide = (state: 'hidden' | 'visible') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it('locks from the account menu, clears cached data and opens unlock', async () => {
    let state = 'unlocked'
    const { calls } = stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'unlocked' ? { state, auto_lock_minutes: 5 } : { state, retry_after_seconds: 0, auto_lock_minutes: 5 }),
      'POST /local/lock/lock': () => {
        state = 'locked'
        return empty()
      },
    })
    const user = userEvent.setup()
    const { router, queryClient } = renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).queryByRole('menuitem', { name: /Sign out/ })).not.toBeInTheDocument()
    await user.click(within(menu).getByRole('menuitem', { name: 'Lock' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    expect(calls.some((c) => c.key === 'POST /local/lock/lock')).toBe(true)
    expect(queryClient.getQueryData(['me'])).toBeUndefined()
  })

  it('locks after the app is hidden for the auto-lock minutes', async () => {
    let state = 'unlocked'
    const { calls } = stubTransport({
      ...unlockedRoutes(),
      'GET /local/lock': () => json(state === 'unlocked' ? { state, auto_lock_minutes: 1 } : { state, retry_after_seconds: 0, auto_lock_minutes: 1 }),
      'POST /local/lock/lock': () => {
        state = 'locked'
        return empty()
      },
    })
    const { router } = renderRoute('/today')
    await screen.findByRole('navigation', { name: 'Main' })
    vi.useFakeTimers()
    act(() => hide('hidden'))
    act(() => vi.advanceTimersByTime(59_000))
    expect(calls.some((c) => c.key === 'POST /local/lock/lock')).toBe(false)
    act(() => vi.advanceTimersByTime(1_000))
    vi.useRealTimers()
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    expect(calls.some((c) => c.key === 'POST /local/lock/lock')).toBe(true)
  })

  it('does not lock when the app comes back in time', async () => {
    const { calls } = stubTransport({ ...unlockedRoutes(), 'POST /local/lock/lock': () => empty() })
    renderRoute('/today')
    await screen.findByRole('navigation', { name: 'Main' })
    vi.useFakeTimers()
    act(() => hide('hidden'))
    act(() => vi.advanceTimersByTime(4 * 60_000))
    act(() => hide('visible'))
    act(() => vi.advanceTimersByTime(10 * 60_000))
    expect(calls.some((c) => c.key === 'POST /local/lock/lock')).toBe(false)
  })

  it('runs queries and changes while the device is offline: the data is on the device', () => {
    const options = createQueryClient().getDefaultOptions()
    expect(options.queries?.networkMode).toBe('always')
    expect(options.mutations?.networkMode).toBe('always')
  })

  it('asks for the lock status again when any query or change answers locked', async () => {
    const client = createQueryClient()
    const locked = () => {
      throw new ApiError({ status: 423, code: 'locked', message: 'Life OS is locked.' })
    }
    client.setQueryData(LOCK_QUERY_KEY, { state: 'unlocked', auto_lock_minutes: 5 })
    await client.fetchQuery({ queryKey: ['me'], queryFn: locked }).catch(() => undefined)
    expect(client.getQueryState(LOCK_QUERY_KEY)?.isInvalidated).toBe(true)

    client.setQueryData(LOCK_QUERY_KEY, { state: 'unlocked', auto_lock_minutes: 5 })
    await new MutationObserver(client, { mutationFn: async () => locked() }).mutate().catch(() => undefined)
    expect(client.getQueryState(LOCK_QUERY_KEY)?.isInvalidated).toBe(true)
  })
})

describe('security settings', () => {
  it('changes the PIN; a wrong current PIN shows on its field', async () => {
    let tries = 0
    const { calls } = stubTransport({
      ...unlockedRoutes(),
      'POST /local/lock/change': () => {
        tries++
        return tries === 1
          ? { status: 422, json: { error: { code: 'validation_failed', message: 'Some fields need attention.', fields: { current_pin: ["That isn't your current PIN."] } } } }
          : empty()
      },
    })
    const user = userEvent.setup()
    const { container } = renderRoute('/settings/security')
    expect(await screen.findByRole('heading', { level: 1, name: 'Security' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Current PIN'), '000000')
    await user.type(screen.getByLabelText('New PIN'), '24681357')
    await user.type(screen.getByLabelText('Confirm new PIN'), '24681350')
    await user.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(await screen.findByText("The PINs don't match.")).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Confirm new PIN'))
    await user.type(screen.getByLabelText('Confirm new PIN'), '24681357')
    await user.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(await screen.findByText("That isn't your current PIN.")).toBeInTheDocument()
    expect(screen.getByLabelText('Current PIN')).toHaveAttribute('aria-invalid', 'true')
    await user.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(await screen.findByText('PIN changed')).toBeInTheDocument()
    expect(calls.filter((c) => c.key === 'POST /local/lock/change').at(-1)?.body).toEqual({ current_pin: '000000', new_pin: '24681357' })
    expect(await axeViolations(container)).toEqual([])
  })

  it('saves the auto-lock time when one is chosen', async () => {
    const { calls } = stubTransport({ ...unlockedRoutes(), 'PUT /local/settings/auto-lock': () => empty() })
    const user = userEvent.setup()
    renderRoute('/settings/security')
    expect(await screen.findByRole('radio', { name: '5 minutes' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: '15 minutes' }))
    await waitFor(() => expect(calls.find((c) => c.key === 'PUT /local/settings/auto-lock')?.body).toEqual({ minutes: 15 }))
  })

  it('is listed as built in Settings', async () => {
    stubTransport(unlockedRoutes())
    renderRoute('/settings')
    expect(await screen.findByRole('link', { name: /Security/ })).toHaveAttribute('href', '/settings/security')
  })
})

