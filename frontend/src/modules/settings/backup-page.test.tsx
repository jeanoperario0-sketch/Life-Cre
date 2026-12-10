import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { empty, json, meExample, stubLocalClient, stubTransport, type StubHandler } from '@/test/local'
import { setLocalClient } from '@/local/client'
import type { LocalResponse } from '@/local/errors'
import { PERSIST_ASKED_KEY } from './storage'
import { REMINDER_DISMISSED_KEY } from './backup-reminder'

const PRIVATE_COPY = 'Your backup is protected only by your PIN. Keep the file private: not in shared folders or public links.'
const NOT_PERSISTED_COPY = 'Your browser may clear Life OS data when space runs low. Back up often.'

const fail = (status: number, code: string, message: string, fields?: Record<string, string[]>): LocalResponse => ({
  status,
  json: { error: { code, message, ...(fields ? { fields } : {}) } },
})

function unlockedRoutes(extra: Record<string, StubHandler> = {}): Record<string, StubHandler> {
  return {
    'GET /local/lock': () => json({ state: 'unlocked', auto_lock_minutes: 5 }),
    'GET /me': () => json(meExample()),
    'GET /notifications/unread-count': () => json({ count: 0 }),
    'GET /local/backup/status': () => json({ last_backup_at: '2026-12-01T08:00:00.000Z', reminder_due: false }),
    ...extra,
  }
}

const original = Object.getOwnPropertyDescriptor(navigator, 'storage')
function stubStorage(storage: Partial<StorageManager> | undefined) {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: storage })
}

beforeEach(() => stubStorage({ persisted: async () => true, persist: async () => true }))
afterEach(() => {
  if (original) Object.defineProperty(navigator, 'storage', original)
  else delete (navigator as { storage?: unknown }).storage
  localStorage.removeItem(PERSIST_ASKED_KEY)
  sessionStorage.removeItem(REMINDER_DISMISSED_KEY)
  vi.restoreAllMocks()
})

describe('Backup and data', () => {
  it('says the file is protected only by the PIN, shows the last backup, and is accessible', async () => {
    stubTransport(unlockedRoutes())
    const { container } = renderRoute('/settings/backup')
    expect(await screen.findByRole('heading', { level: 1, name: 'Backup and data' })).toBeInTheDocument()
    expect(screen.getByText(PRIVATE_COPY)).toBeInTheDocument()
    expect(await screen.findByText(/Last backup/)).toBeInTheDocument()
    expect(screen.queryByText(NOT_PERSISTED_COPY)).not.toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('warns when the browser has not made storage persistent', async () => {
    stubStorage({ persisted: async () => false })
    stubTransport(unlockedRoutes())
    renderRoute('/settings/backup')
    expect(await screen.findByText(NOT_PERSISTED_COPY)).toBeInTheDocument()
  })

  it('warns when the browser cannot report persistent storage at all', async () => {
    stubStorage(undefined)
    stubTransport(unlockedRoutes())
    renderRoute('/settings/backup')
    expect(await screen.findByText(NOT_PERSISTED_COPY)).toBeInTheDocument()
  })

  it('downloads the backup under its life-os-backup name', async () => {
    const createObjectURL = vi.fn(() => 'blob:backup')
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    let status = { last_backup_at: null as string | null, reminder_due: true }
    const { calls } = stubTransport(
      unlockedRoutes({
        'GET /local/backup/status': () => json(status),
        'POST /local/backup/export': () => {
          status = { last_backup_at: '2026-12-10T08:00:00.000Z', reminder_due: false }
          return json({ file_name: 'life-os-backup-2026-12-10.lifeos', bytes: new Uint8Array([1, 2, 3]) })
        },
      }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/backup')
    expect(await screen.findByText('No backup yet.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Download backup' }))
    await waitFor(() => expect(downloads).toEqual(['life-os-backup-2026-12-10.lifeos']))
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(calls.filter((c) => c.key === 'POST /local/backup/export')).toHaveLength(1)
    expect(await screen.findByText(/Last backup/)).toBeInTheDocument()
  })

  it('restores: reads the file, asks to confirm the replacement and for the backup PIN, then opens unlock', async () => {
    let lockState = 'unlocked'
    const { calls } = stubTransport(
      unlockedRoutes({
        'GET /local/lock': () =>
          json(lockState === 'unlocked' ? { state: 'unlocked', auto_lock_minutes: 5 } : { state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }),
        'POST /local/backup/inspect': () => json({ created_at: '2026-11-20T08:00:00.000Z', schema_version: 1, app_version: '0.0.0' }),
        'POST /local/backup/import': (body) => {
          if ((body as { pin: string }).pin !== '111111') return fail(422, 'wrong_pin', "That PIN doesn't open this backup. Use the PIN you had when you made it.")
          lockState = 'locked'
          return empty()
        },
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/settings/backup')
    const file = new File([new Uint8Array([76, 73, 70, 69])], 'life-os-backup-2026-11-20.lifeos')
    await user.upload(await screen.findByLabelText('Backup file'), file)
    expect(await screen.findByText(/Made on/)).toBeInTheDocument()
    expect(calls.find((c) => c.key === 'POST /local/backup/inspect')?.body).toEqual({ file: new Uint8Array([76, 73, 70, 69]) })

    await user.click(screen.getByRole('button', { name: 'Restore this backup' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Replace the data on this device?' })
    expect(within(dialog).getByText(/Everything on this device now is replaced by the backup\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/Your PIN becomes the one you used when you made this backup\./)).toBeInTheDocument()
    const pin = within(dialog).getByLabelText('PIN used for this backup')
    await waitFor(() => expect(pin).toHaveFocus())

    await user.type(pin, '222222')
    await user.click(within(dialog).getByRole('button', { name: 'Replace my data' }))
    expect(await within(dialog).findByText("That PIN doesn't open this backup. Use the PIN you had when you made it.")).toBeInTheDocument()
    expect(pin).toHaveValue('')
    expect(router.state.location.pathname).toBe('/settings/backup')

    await user.type(pin, '111111')
    await user.click(within(dialog).getByRole('button', { name: 'Replace my data' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/unlock'))
    const imports = calls.filter((c) => c.key === 'POST /local/backup/import')
    expect(imports.at(-1)?.body).toEqual({ file: new Uint8Array([76, 73, 70, 69]), pin: '111111' })
    expect(await screen.findByText('Backup restored. Unlock with the PIN you used when you made it.')).toBeInTheDocument()
  })

  it('cancelling the restore changes nothing', async () => {
    const { calls } = stubTransport(
      unlockedRoutes({ 'POST /local/backup/inspect': () => json({ created_at: '2026-11-20T08:00:00.000Z', schema_version: 1, app_version: '0.0.0' }) }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/backup')
    await user.upload(await screen.findByLabelText('Backup file'), new File([new Uint8Array([1])], 'b.lifeos'))
    const restore = await screen.findByRole('button', { name: 'Restore this backup' })
    await user.click(restore)
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(restore).toHaveFocus()
    expect(calls.some((c) => c.key === 'POST /local/backup/import')).toBe(false)
  })

  it('says why a chosen file cannot be restored', async () => {
    stubTransport(
      unlockedRoutes({
        'POST /local/backup/inspect': () =>
          fail(422, 'backup_too_new', 'This backup is from a newer version of Life OS. Update the app, then try again.'),
      }),
    )
    const user = userEvent.setup()
    renderRoute('/settings/backup')
    await user.upload(await screen.findByLabelText('Backup file'), new File([new Uint8Array([1])], 'b.lifeos'))
    expect(await screen.findByText('This backup is from a newer version of Life OS. Update the app, then try again.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Restore this backup' })).not.toBeInTheDocument()
  })

  it('links to Erase', async () => {
    stubTransport(unlockedRoutes())
    renderRoute('/settings/backup')
    expect(await screen.findByRole('link', { name: 'Erase Life OS on this device' })).toHaveAttribute('href', '/erase')
  })

  it('is listed in Settings in place of Privacy', async () => {
    stubTransport(unlockedRoutes())
    renderRoute('/settings')
    expect(await screen.findByRole('link', { name: /Backup and data/ })).toHaveAttribute('href', '/settings/backup')
    expect(screen.getByRole('link', { name: /Security/ })).toHaveAttribute('href', '/settings/security')
    expect(screen.queryByText('Privacy')).not.toBeInTheDocument()
  })
})

describe('Erase', () => {
  const lockedRoutes = (state: { lock: string }) => ({
    'GET /local/lock': () =>
      json(state.lock === 'locked' ? { state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 } : { state: 'no_pin', auto_lock_minutes: 5 }),
    'POST /local/erase': (body: unknown) => {
      if ((body as { confirm?: string }).confirm !== 'ERASE') return fail(422, 'validation_failed', 'Some fields need attention.', { confirm: ['Type ERASE to confirm.'] })
      state.lock = 'no_pin'
      return empty()
    },
  })

  it('needs ERASE typed, then erases, restarts the worker and opens setup', async () => {
    const client = stubLocalClient()
    setLocalClient(client)
    const state = { lock: 'locked' }
    const { calls } = stubTransport(lockedRoutes(state))
    const user = userEvent.setup()
    const { router, container } = renderRoute('/erase')
    expect(await screen.findByRole('heading', { level: 1, name: 'Erase Life OS' })).toBeInTheDocument()
    expect(screen.getByText(/your journal can't be recovered by anyone/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])

    const input = screen.getByLabelText('Type ERASE to confirm')
    await user.type(input, 'erase')
    await user.click(screen.getByRole('button', { name: 'Erase everything' }))
    expect(await screen.findByText('Type ERASE to confirm.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(calls.some((c) => c.key === 'POST /local/erase')).toBe(false)

    await user.clear(input)
    await user.type(input, 'ERASE')
    await user.click(screen.getByRole('button', { name: 'Erase everything' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(calls.find((c) => c.key === 'POST /local/erase')?.body).toEqual({ confirm: 'ERASE' })
    expect(client.retries).toBe(1)
  })

  it('says so when the erase did not finish, and restarts the worker', async () => {
    const client = stubLocalClient()
    setLocalClient(client)
    stubTransport({
      'GET /local/lock': () => json({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 }),
      'POST /local/erase': () => fail(500, 'local_error', 'Something went wrong on this device. Try again.'),
    })
    const user = userEvent.setup()
    const { router } = renderRoute('/erase')
    await user.type(await screen.findByLabelText('Type ERASE to confirm'), 'ERASE')
    await user.click(screen.getByRole('button', { name: 'Erase everything' }))
    expect(await screen.findByText('Something went wrong on this device. Try again.')).toBeInTheDocument()
    expect(client.retries).toBe(1)
    expect(router.state.location.pathname).toBe('/erase')
  })
})

describe('backup reminder on Today', () => {
  const today = (status: { last_backup_at: string | null; reminder_due: boolean }) =>
    unlockedRoutes({
      'GET /local/backup/status': () => json(status),
      'GET /dashboard/today': () =>
        json({ local_date: '2026-12-10', time_zone: 'Asia/Manila', habits: null, plan: null, mood: null, water: null, journal: null, money: null }),
    })

  it('shows when due, links to Backup and data, and can be dismissed for the session', async () => {
    stubTransport(today({ last_backup_at: null, reminder_due: true }))
    const user = userEvent.setup()
    renderRoute('/today')
    const banner = await screen.findByRole('region', { name: 'Backup reminder' })
    expect(within(banner).getByRole('link', { name: 'Back up now' })).toHaveAttribute('href', '/settings/backup')
    await user.click(within(banner).getByRole('button', { name: 'Dismiss backup reminder' }))
    expect(screen.queryByRole('region', { name: 'Backup reminder' })).not.toBeInTheDocument()
    expect(sessionStorage.getItem(REMINDER_DISMISSED_KEY)).toBe('1')
  })

  it('stays hidden when no reminder is due', async () => {
    stubTransport(today({ last_backup_at: '2026-12-09T08:00:00.000Z', reminder_due: false }))
    renderRoute('/today')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    await screen.findByText('All areas are hidden')
    expect(screen.queryByRole('region', { name: 'Backup reminder' })).not.toBeInTheDocument()
  })
})

describe('persistent storage', () => {
  it('is asked for once, on the first unlock', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persisted: async () => false, persist })
    let state = 'locked'
    stubTransport(
      unlockedRoutes({
        'GET /local/lock': () => json(state === 'locked' ? { state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 } : { state: 'unlocked', auto_lock_minutes: 5 }),
        'POST /local/lock/unlock': () => {
          state = 'unlocked'
          return json({ state: 'unlocked', auto_lock_minutes: 5 })
        },
      }),
    )
    const user = userEvent.setup()
    const first = renderRoute('/unlock')
    await user.type(await screen.findByLabelText('PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/today'))
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem(PERSIST_ASKED_KEY)).toBe('granted')
    first.unmount()

    state = 'locked'
    const second = renderRoute('/unlock')
    await user.type(await screen.findByLabelText('PIN'), '123456')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))
    await waitFor(() => expect(second.router.state.location.pathname).toBe('/today'))
    expect(persist).toHaveBeenCalledTimes(1)
  })
})
