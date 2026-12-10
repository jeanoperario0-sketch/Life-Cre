import { describe, expect, it } from 'vitest'
import { openMemoryDatabase } from '../db/database'
import { memorySnapshots, migrate } from '../db/migrations'
import { LockService } from '../lock/lock-service'
import { LocalRouter } from '../router'
import { registerRoutes } from '../routes'
import type { HttpMethod } from '@/services/api-client'
import { UNLOCKED_ROUTES } from './foundation'

const PIN = '123456'

async function harness() {
  const db = await openMemoryDatabase()
  await migrate(db, memorySnapshots())
  const clock = { now: new Date('2026-12-10T15:30:00.000Z') }
  const lock = new LockService(db, () => clock.now, { iterations: 1_000 })
  const router = new LocalRouter()
  registerRoutes(router, { db, lock, snapshots: memorySnapshots(), importCopy: memorySnapshots(), erase: async () => {} })
  const call = (method: HttpMethod, path: string, body?: unknown) =>
    router.dispatch({ method, path, body }, { db, now: clock.now, keys: lock.keys() })
  const data = <T = Record<string, unknown>>(res: { json: unknown }) => (res.json as { data: T }).data
  const error = (res: { json: unknown }) =>
    (res.json as { error: { code: string; message: string; fields?: Record<string, string[]>; current?: unknown } }).error
  return { db, lock, clock, call, data, error }
}

async function unlocked(profile: { display_name?: string; currency?: string } = {}) {
  const h = await harness()
  expect((await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP', ...profile })).status).toBe(204)
  expect(h.data(await h.call('POST', '/local/lock/unlock', { pin: PIN }))).toEqual({ state: 'unlocked', auto_lock_minutes: 5 })
  return h
}

describe('lock routes', () => {
  it('reports no_pin with the default auto-lock on a fresh device', async () => {
    const h = await harness()
    const res = await h.call('GET', '/local/lock')
    expect(res.status).toBe(200)
    expect(h.data(res)).toEqual({ state: 'no_pin', auto_lock_minutes: 5 })
  })

  it('sets up once; a second setup is 409 already_set_up', async () => {
    const h = await harness()
    expect((await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP' })).status).toBe(204)
    expect(h.data(await h.call('GET', '/local/lock'))).toEqual({ state: 'locked', retry_after_seconds: 0, auto_lock_minutes: 5 })
    const again = await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP' })
    expect(again.status).toBe(409)
    expect(h.error(again).code).toBe('already_set_up')
  })

  it('validates setup input', async () => {
    const h = await harness()
    const res = await h.call('POST', '/local/lock/setup', { pin: '12345', display_name: 'Sam', currency: 'pesos' })
    expect(res.status).toBe(422)
    expect(Object.keys(h.error(res).fields ?? {}).sort()).toEqual(['currency', 'pin'])
    expect(h.data(await h.call('GET', '/local/lock'))).toMatchObject({ state: 'no_pin' })
  })

  it('uses "You" when the display name is left empty', async () => {
    const h = await unlocked({ display_name: '   ' })
    expect(h.data(await h.call('GET', '/me'))).toMatchObject({ display_name: 'You' })
  })

  it('refuses a PIN that is not 6 to 12 digits without counting an attempt', async () => {
    const h = await harness()
    await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP' })
    const res = await h.call('POST', '/local/lock/unlock', { pin: '12' })
    expect(res.status).toBe(422)
    expect(h.error(res).fields).toEqual({ pin: ['Use 6 to 12 digits.'] })
    expect(h.db.get<{ failed_attempts: number }>('SELECT failed_attempts FROM lock')?.failed_attempts).toBe(0)
  })

  it('answers a wrong PIN with the locked state, and the right one with unlocked', async () => {
    const h = await harness()
    await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP' })
    expect(h.data(await h.call('POST', '/local/lock/unlock', { pin: '000000' }))).toEqual({
      state: 'locked',
      retry_after_seconds: 0,
      auto_lock_minutes: 5,
    })
    expect(h.data(await h.call('POST', '/local/lock/unlock', { pin: PIN }))).toMatchObject({ state: 'unlocked' })
  })

  it('locks again on POST /local/lock/lock', async () => {
    const h = await unlocked()
    expect((await h.call('POST', '/local/lock/lock')).status).toBe(204)
    expect((await h.call('GET', '/me')).status).toBe(423)
  })

  it('changes the PIN; a wrong current PIN is 422 on current_pin', async () => {
    const h = await unlocked()
    const wrong = await h.call('POST', '/local/lock/change', { current_pin: '000000', new_pin: '654321' })
    expect(wrong.status).toBe(422)
    expect(Object.keys(h.error(wrong).fields ?? {})).toEqual(['current_pin'])
    const short = await h.call('POST', '/local/lock/change', { current_pin: PIN, new_pin: '1234' })
    expect(h.error(short).fields).toEqual({ new_pin: ['Use 6 to 12 digits.'] })
    expect((await h.call('POST', '/local/lock/change', { current_pin: PIN, new_pin: '654321' })).status).toBe(204)
    await h.call('POST', '/local/lock/lock')
    expect(h.data(await h.call('POST', '/local/lock/unlock', { pin: '654321' }))).toMatchObject({ state: 'unlocked' })
  })

  it('says how long to wait when a PIN change is refused during a delay', async () => {
    const h = await unlocked()
    for (let i = 0; i < 6; i++) await h.call('POST', '/local/lock/change', { current_pin: '000000', new_pin: '654321' })
    const res = await h.call('POST', '/local/lock/change', { current_pin: PIN, new_pin: '654321' })
    expect(res.status).toBe(422)
    expect(h.error(res).fields).toEqual({ current_pin: ['Too many tries. Try again in 30 seconds.'] })
  })

  it('stores the auto-lock minutes and accepts only 1, 5, 15 or 30', async () => {
    const h = await unlocked()
    expect((await h.call('PUT', '/local/settings/auto-lock', { minutes: 15 })).status).toBe(204)
    expect(h.data(await h.call('GET', '/local/lock'))).toEqual({ state: 'unlocked', auto_lock_minutes: 15 })
    const bad = await h.call('PUT', '/local/settings/auto-lock', { minutes: 7 })
    expect(bad.status).toBe(422)
    expect(Object.keys(h.error(bad).fields ?? {})).toEqual(['minutes'])
  })
})

describe('lock gate', () => {
  it('answers 423 locked on /me while locked, before and after setup', async () => {
    const h = await harness()
    const before = await h.call('GET', '/me')
    expect(before.status).toBe(423)
    expect(h.error(before)).toEqual({ code: 'locked', message: 'Life OS is locked.' })
    await h.call('POST', '/local/lock/setup', { pin: PIN, display_name: 'Sam', currency: 'PHP' })
    expect((await h.call('GET', '/me')).status).toBe(423)
    expect((await h.call('GET', '/dashboard/today')).status).toBe(423)
    expect((await h.call('PUT', '/local/settings/auto-lock', { minutes: 1 })).status).toBe(423)
    expect((await h.call('POST', '/local/lock/lock')).status).toBe(423)
  })

  it('lets only the lock screens through while locked, and the list can grow', () => {
    expect([...UNLOCKED_ROUTES].sort()).toEqual(['GET /local/lock', 'POST /local/erase', 'POST /local/lock/setup', 'POST /local/lock/unlock'])
  })

  it('still answers 501 for an unknown route', async () => {
    const h = await unlocked()
    expect((await h.call('GET', '/nowhere')).status).toBe(501)
  })
})

describe('profile', () => {
  it('returns the profile as Me after unlock, with no email', async () => {
    const h = await unlocked()
    const memberId = h.db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'member_id'")?.value
    const me = h.data(await h.call('GET', '/me'))
    expect(me).toMatchObject({
      id: memberId,
      email: null,
      display_name: 'Sam',
      state: 'active',
      email_verified: true,
      two_factor_enabled: false,
      currency: 'PHP',
      currency_minor_unit: 2,
      week_start: 1,
      theme: 'system',
      units: 'metric',
      show_streaks: true,
      visible_modules: ['self_care', 'habits', 'journal', 'money', 'plan', 'growth', 'insights'],
      version: 1,
    })
    expect(typeof me.time_zone).toBe('string')
  })

  it('gives JPY zero decimal places', async () => {
    const h = await unlocked({ currency: 'JPY' })
    expect(h.data(await h.call('GET', '/me'))).toMatchObject({ currency: 'JPY', currency_minor_unit: 0 })
  })

  it('updates show_streaks with a version check', async () => {
    const h = await unlocked()
    h.clock.now = new Date('2026-12-10T16:00:00.000Z')
    const res = await h.call('PATCH', '/me', { show_streaks: false, version: 1 })
    expect(res.status).toBe(200)
    expect(h.data(res)).toMatchObject({ show_streaks: false, version: 2 })
    expect(h.db.get<{ updated_at: string }>('SELECT updated_at FROM profile')?.updated_at).toBe('2026-12-10T16:00:00.000Z')

    const stale = await h.call('PATCH', '/me', { show_streaks: true, version: 1 })
    expect(stale.status).toBe(409)
    expect(h.error(stale).code).toBe('version_conflict')
    expect(h.error(stale).current).toMatchObject({ show_streaks: false, version: 2 })

    const other = await h.call('PATCH', '/me', { display_name: 'X', version: 2 })
    expect(other.status).toBe(422)
  })
})

describe('today and notifications', () => {
  it('gives today in the profile time zone with every section null', async () => {
    const h = await unlocked()
    h.db.exec("UPDATE profile SET time_zone = 'Asia/Manila'")
    h.clock.now = new Date('2026-12-10T17:30:00.000Z') // 01:30 on 11 December in Manila
    const res = await h.call('GET', '/dashboard/today')
    expect(h.data(res)).toEqual({
      local_date: '2026-12-11',
      time_zone: 'Asia/Manila',
      habits: null,
      plan: null,
      mood: null,
      water: null,
      journal: null,
      money: null,
    })
  })

  it('has no notifications yet', async () => {
    const h = await unlocked()
    expect(h.data(await h.call('GET', '/notifications/unread-count'))).toEqual({ count: 0 })
    expect((await h.call('GET', '/notifications?filter=all&per_page=25')).json).toEqual({
      data: [],
      meta: { next_cursor: null, per_page: 25 },
    })
    expect((await h.call('POST', '/notifications/read-all')).status).toBe(204)
  })
})
