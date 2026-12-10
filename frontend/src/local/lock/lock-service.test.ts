import { describe, expect, it } from 'vitest'
import { openMemoryDatabase, type Database } from '../db/database'
import { memorySnapshots, migrate } from '../db/migrations'
import { LocalError } from '../errors'
import { decryptText, encryptText } from '../crypto/keys'
import { LockService } from './lock-service'

const PIN = '123456'
const WRONG = '000000'
const FAST = { iterations: 1_000 }
const PROFILE = { display_name: 'Sam', currency: 'PHP' }

function clock(start = '2026-12-10T10:00:00.000Z') {
  let t = Date.parse(start)
  return {
    now: () => new Date(t),
    advance: (seconds: number) => {
      t += seconds * 1000
    },
  }
}

async function freshDb(): Promise<Database> {
  const db = await openMemoryDatabase()
  await migrate(db, memorySnapshots())
  return db
}

async function setUp() {
  const db = await freshDb()
  const time = clock()
  const service = new LockService(db, time.now, FAST)
  await service.setup(PIN, PROFILE)
  return { db, time, service }
}

const attempts = (db: Database) =>
  db.get<{ failed_attempts: number; locked_until: string | null }>('SELECT failed_attempts, locked_until FROM lock')

async function failTimes(service: LockService, n: number) {
  let last
  for (let i = 0; i < n; i++) last = await service.unlock(WRONG)
  return last
}

describe('LockService', () => {
  it('reads no_pin on a fresh database', async () => {
    const service = new LockService(await freshDb(), clock().now, FAST)
    expect(service.status()).toEqual({ state: 'no_pin' })
    expect(service.keys()).toBeNull()
  })

  it('setup stores the profile, the lock and a member id in one go, then reads locked', async () => {
    const { db, service } = await setUp()
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(service.keys()).toBeNull()

    const profile = db.get<Record<string, unknown>>('SELECT * FROM profile')!
    expect(profile).toMatchObject({
      id: 'me',
      display_name: 'Sam',
      currency: 'PHP',
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: navigator.language,
      week_start: 1,
      units: 'metric',
      show_streaks: 1,
      version: 1,
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T10:00:00.000Z',
    })
    expect(JSON.parse(profile.visible_modules as string)).toEqual([
      'self_care', 'habits', 'journal', 'money', 'plan', 'growth', 'insights',
    ])

    const lock = db.get<Record<string, unknown>>('SELECT * FROM lock')!
    expect(lock).toMatchObject({ id: 'lock', iterations: 1_000, failed_attempts: 0, locked_until: null })
    expect((lock.salt as Uint8Array).byteLength).toBe(16)
    expect((lock.wrap_iv as Uint8Array).byteLength).toBe(12)

    const member = db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'member_id'")!
    expect(member.value).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('stores 600,000 iterations when none are given', async () => {
    const db = await freshDb()
    await new LockService(db, clock().now).setup(PIN, PROFILE)
    expect(db.get('SELECT iterations FROM lock')).toEqual({ iterations: 600_000 })
  }, 20_000)

  it('refuses a second setup with already_set_up and leaves the first in place', async () => {
    const { db, service } = await setUp()
    const before = db.get('SELECT wrapped_key FROM lock')
    const error = await service.setup('999999', PROFILE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalError)
    expect((error as LocalError).status).toBe(409)
    expect((error as LocalError).code).toBe('already_set_up')
    expect(db.get('SELECT wrapped_key FROM lock')).toEqual(before)
  })

  it('refuses an invalid PIN at setup with a field error and writes nothing', async () => {
    const db = await freshDb()
    const service = new LockService(db, clock().now, FAST)
    const error = await service.setup('12345', PROFILE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalError)
    expect((error as LocalError).status).toBe(422)
    expect((error as LocalError).code).toBe('validation_failed')
    expect(Object.keys((error as LocalError).fields!)).toEqual(['pin'])
    expect(db.get('SELECT count(*) AS n FROM profile')).toEqual({ n: 0 })
    expect(db.get('SELECT count(*) AS n FROM lock')).toEqual({ n: 0 })
    expect(db.get('SELECT count(*) AS n FROM app_settings')).toEqual({ n: 0 })
    expect(service.status()).toEqual({ state: 'no_pin' })
  })

  it('rolls the whole setup back when a write fails', async () => {
    const db = await freshDb()
    db.exec("INSERT INTO app_settings (key, value) VALUES ('member_id', 'already-there')")
    const service = new LockService(db, clock().now, FAST)
    await expect(service.setup(PIN, PROFILE)).rejects.toThrow()
    expect(db.get('SELECT count(*) AS n FROM profile')).toEqual({ n: 0 })
    expect(db.get('SELECT count(*) AS n FROM lock')).toEqual({ n: 0 })
    expect(service.status()).toEqual({ state: 'no_pin' })
  })

  it('unlocks with the right PIN and hands out a working key ring', async () => {
    const { service } = await setUp()
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
    expect(service.status()).toEqual({ state: 'unlocked' })
    const ring = service.keys()
    expect(ring).not.toBeNull()
    expect(ring!.dataKey.extractable).toBe(false)
    expect(await decryptText(ring!, await encryptText(ring!, 'note'))).toBe('note')
  })

  it('lock() forgets the key ring', async () => {
    const { service } = await setUp()
    await service.unlock(PIN)
    service.lock()
    expect(service.keys()).toBeNull()
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
  })

  it('gives no delay for the first 5 wrong PINs', async () => {
    const { db, service } = await setUp()
    for (let i = 1; i <= 5; i++) {
      expect(await service.unlock(WRONG)).toEqual({ state: 'locked', retry_after_seconds: 0 })
    }
    expect(attempts(db)).toEqual({ failed_attempts: 5, locked_until: null })
    expect(service.keys()).toBeNull()
  })

  it('waits 30 s after the 6th wrong PIN and 60 s after the 7th', async () => {
    const { db, time, service } = await setUp()
    expect(await failTimes(service, 6)).toEqual({ state: 'locked', retry_after_seconds: 30 })
    expect(attempts(db)).toEqual({ failed_attempts: 6, locked_until: '2026-12-10T10:00:30.000Z' })
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 30 })
    time.advance(10)
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 20 })
    time.advance(20)
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(await service.unlock(WRONG)).toEqual({ state: 'locked', retry_after_seconds: 60 })
    expect(attempts(db)!.failed_attempts).toBe(7)
  })

  it('doubles the delay per further failure and caps it at 900 s', async () => {
    const { service, time } = await setUp()
    await failTimes(service, 5)
    const delays: number[] = []
    for (let i = 0; i < 8; i++) {
      const status = await service.unlock(WRONG)
      if (status.state !== 'locked') throw new Error('expected locked')
      delays.push(status.retry_after_seconds)
      time.advance(status.retry_after_seconds)
    }
    expect(delays).toEqual([30, 60, 120, 240, 480, 900, 900, 900])
  })

  it('refuses even the right PIN while delayed, without counting the attempt', async () => {
    const { db, time, service } = await setUp()
    await failTimes(service, 6)
    time.advance(5)
    expect(await service.unlock(PIN)).toEqual({ state: 'locked', retry_after_seconds: 25 })
    expect(await service.unlock(WRONG)).toEqual({ state: 'locked', retry_after_seconds: 25 })
    expect(service.keys()).toBeNull()
    expect(attempts(db)).toEqual({ failed_attempts: 6, locked_until: '2026-12-10T10:00:30.000Z' })
  })

  it('resets the counter after a correct PIN', async () => {
    const { db, time, service } = await setUp()
    await failTimes(service, 6)
    time.advance(30)
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
    expect(attempts(db)).toEqual({ failed_attempts: 0, locked_until: null })
    service.lock()
    expect(await failTimes(service, 5)).toEqual({ state: 'locked', retry_after_seconds: 0 })
  })

  it('keeps the failed-attempt count and the delay across a reopen of the database', async () => {
    const { db, time, service } = await setUp()
    await failTimes(service, 6)
    const reopened = await openMemoryDatabase()
    reopened.importBytes(db.exportBytes())
    db.close()

    const again = new LockService(reopened, time.now, FAST)
    expect(again.status()).toEqual({ state: 'locked', retry_after_seconds: 30 })
    expect(await again.unlock(PIN)).toEqual({ state: 'locked', retry_after_seconds: 30 })
    time.advance(30)
    expect(await again.unlock(WRONG)).toEqual({ state: 'locked', retry_after_seconds: 60 })
    expect(attempts(reopened)!.failed_attempts).toBe(7)
  })

  it('never waits longer than the rule allows when the clock moves backwards', async () => {
    const { db, time, service } = await setUp()
    await failTimes(service, 6) // locked_until = 10:00:30 by a clock that was a day ahead
    time.advance(-86_400)
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 30 })
    expect(await service.unlock(PIN)).toEqual({ state: 'locked', retry_after_seconds: 30 })
    expect(attempts(db)!.failed_attempts).toBe(6)
    time.advance(10)
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 20 })
    time.advance(20)
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
  })

  it('caps the wait at 900 s after many failures and a clock moved back', async () => {
    const { time, service } = await setUp()
    await failTimes(service, 5)
    for (let i = 0; i < 7; i++) {
      const status = await service.unlock(WRONG)
      if (status.state === 'locked') time.advance(status.retry_after_seconds)
    }
    await service.unlock(WRONG) // 13th failure: 900 s
    time.advance(-365 * 86_400)
    const status = service.status()
    expect(status.state).toBe('locked')
    expect(status.state === 'locked' && status.retry_after_seconds).toBe(900)
    time.advance(900)
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
  })

  it('lock() wins over an unlock that is still deriving the key', async () => {
    const { db, service } = await setUp()
    const pending = service.unlock(PIN)
    service.lock()
    expect(await pending).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(service.keys()).toBeNull()
    expect(attempts(db)).toEqual({ failed_attempts: 0, locked_until: null })
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
  })

  it('lock() during key derivation keeps the service locked', async () => {
    const db = await freshDb()
    const service = new LockService(db, clock().now) // 600,000 iterations: derivation takes a while
    await service.setup(PIN, PROFILE)
    const pending = service.unlock(PIN)
    await new Promise((resolve) => setTimeout(resolve, 20)) // the attempt has started deriving
    service.lock()
    expect(await pending).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(service.keys()).toBeNull()
    expect(service.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
  }, 20_000)

  it('counts concurrent attempts one at a time', async () => {
    const { db, service } = await setUp()
    const results = await Promise.all(Array.from({ length: 8 }, () => service.unlock(WRONG)))
    expect(results.map((r) => (r.state === 'locked' ? r.retry_after_seconds : -1))).toEqual([0, 0, 0, 0, 0, 30, 30, 30])
    expect(attempts(db)!.failed_attempts).toBe(6)
  })

  it('changes the PIN; data written before stays readable with the new PIN', async () => {
    const { db, service } = await setUp()
    await service.unlock(PIN)
    const sealed = await encryptText(service.keys()!, 'before the change')
    const oldSalt = Array.from(db.get<{ salt: Uint8Array }>('SELECT salt FROM lock')!.salt)

    expect(await service.changePin(PIN, '24681357')).toBe(true)
    expect(Array.from(db.get<{ salt: Uint8Array }>('SELECT salt FROM lock')!.salt)).not.toEqual(oldSalt)
    expect(service.status()).toEqual({ state: 'unlocked' })

    service.lock()
    expect(await service.unlock(PIN)).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect(await service.unlock('24681357')).toEqual({ state: 'unlocked' })
    expect(await decryptText(service.keys()!, sealed)).toBe('before the change')
  })

  it('changePin returns false for a wrong current PIN, counts it, and keeps the old PIN', async () => {
    const { db, service } = await setUp()
    await service.unlock(PIN)
    const before = db.get('SELECT salt, wrapped_key, wrap_iv FROM lock')
    expect(await service.changePin(WRONG, '24681357')).toBe(false)
    expect(db.get('SELECT salt, wrapped_key, wrap_iv FROM lock')).toEqual(before)
    expect(attempts(db)!.failed_attempts).toBe(1)
    expect(service.keys()).not.toBeNull()
  })

  it('changePin is refused while delayed, even with the right PIN', async () => {
    const { db, time, service } = await setUp()
    await service.unlock(PIN)
    for (let i = 0; i < 6; i++) await service.changePin(WRONG, '24681357')
    expect(attempts(db)!.failed_attempts).toBe(6)
    expect(await service.changePin(PIN, '24681357')).toBe(false)
    expect(attempts(db)!.failed_attempts).toBe(6)
    time.advance(30)
    expect(await service.changePin(PIN, '24681357')).toBe(true)
    expect(attempts(db)).toEqual({ failed_attempts: 0, locked_until: null })
  })

  it('retryAfterSeconds reports the running delay, and 0 before setup', async () => {
    expect(new LockService(await freshDb(), clock().now, FAST).retryAfterSeconds()).toBe(0)
    const { time, service } = await setUp()
    expect(service.retryAfterSeconds()).toBe(0)
    await failTimes(service, 6)
    expect(service.retryAfterSeconds()).toBe(30)
    time.advance(12)
    expect(service.retryAfterSeconds()).toBe(18)
  })

  it('unlock before setup reads no_pin', async () => {
    const service = new LockService(await freshDb(), clock().now, FAST)
    expect(await service.unlock(PIN)).toEqual({ state: 'no_pin' })
  })

  it('changePin needs an unlocked service', async () => {
    const { service } = await setUp()
    const error = await service.changePin(PIN, '24681357').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalError)
    expect((error as LocalError).code).toBe('locked')
  })

  it('changePin rejects an invalid new PIN with a new_pin field error', async () => {
    const { service } = await setUp()
    await service.unlock(PIN)
    const error = await service.changePin(PIN, '12ab56').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalError)
    expect((error as LocalError).status).toBe(422)
    expect(Object.keys((error as LocalError).fields!)).toEqual(['new_pin'])
  })
  it('changePin is refused when the app locks (or a restore starts) while the new key is derived; the lock row is unchanged', async () => {
    // Slow enough that the lock below lands while the keys are derived.
    const db = await freshDb()
    const service = new LockService(db, clock().now, { iterations: 200_000 })
    await service.setup(PIN, PROFILE)
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
    const row = () => db.get<Record<string, unknown>>('SELECT salt, iterations, wrapped_key, wrap_iv FROM lock')
    const before = row()

    const changing = service.changePin(PIN, '987654')
    await new Promise((resolve) => setTimeout(resolve, 0)) // the change has started deriving
    // Auto-lock, Lock now, or a backup import (which locks first) while PBKDF2 runs.
    service.lock()
    const error = await changing.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LocalError)
    expect((error as LocalError).status).toBe(423)
    expect(row()).toEqual(before)
    // The old PIN still opens the data; the new one does not.
    expect(await service.unlock('987654')).toMatchObject({ state: 'locked' })
    expect(await service.unlock(PIN)).toEqual({ state: 'unlocked' })
  })
})
