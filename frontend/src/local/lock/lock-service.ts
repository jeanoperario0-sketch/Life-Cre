import { PBKDF2_ITERATIONS, createKeyRing, isValidPin, rewrap, unwrapKeyRing, type KeyRing, type WrappedKey } from '../crypto/keys'
import type { Database } from '../db/database'
import { LocalError } from '../errors'

export type LockStatus = { state: 'no_pin' } | { state: 'locked'; retry_after_seconds: number } | { state: 'unlocked' }

export interface ProfileInput { display_name: string; currency: string }

export interface LockServiceOptions {
  /** Tests only: a small PBKDF2 count keeps them fast. Production uses PBKDF2_ITERATIONS. */
  iterations?: number
}

export const ALL_MODULES = ['self_care', 'habits', 'journal', 'money', 'plan', 'growth', 'insights'] as const

const FREE_ATTEMPTS = 5
const FIRST_DELAY_SECONDS = 30
const MAX_DELAY_SECONDS = 900
const PIN_MESSAGE = 'Use 6 to 12 digits.'

interface LockRow {
  salt: Uint8Array
  iterations: number
  wrapped_key: Uint8Array
  wrap_iv: Uint8Array
  failed_attempts: number
  locked_until: string | null
}

/** Seconds to wait after `failures` wrong PINs in a row: none for the first 5, then 30 s doubling, capped at 15 min. */
export function delayAfter(failures: number): number {
  if (failures <= FREE_ATTEMPTS) return 0
  const doublings = Math.min(failures - FREE_ATTEMPTS - 1, 10) // 30 * 2^10 is already past the cap
  return Math.min(MAX_DELAY_SECONDS, FIRST_DELAY_SECONDS * 2 ** doublings)
}

const toWrapped = (row: LockRow): WrappedKey => ({
  salt: row.salt,
  iterations: Number(row.iterations),
  wrappedKey: row.wrapped_key,
  wrapIv: row.wrap_iv,
})

/**
 * Runs in the worker. Owns the unwrapped KeyRing, in memory only. PIN attempts run one at a time so concurrent
 * calls cannot slip past the delay rule or lose a failure count.
 */
export class LockService {
  readonly #db: Database
  readonly #now: () => Date
  readonly #iterations: number
  #ring: KeyRing | null = null
  /** Bumped by lock(); an unlock installs its ring only if this is unchanged since it started. */
  #generation = 0
  #queue: Promise<unknown> = Promise.resolve()

  constructor(db: Database, now: () => Date, options: LockServiceOptions = {}) {
    this.#db = db
    this.#now = now
    this.#iterations = options.iterations ?? PBKDF2_ITERATIONS
  }

  /**
   * The PBKDF2 count this device derives PIN keys with: PBKDF2_ITERATIONS, except in tests that pass a small one. It is
   * also the floor for a backup's count on restore, so a crafted file cannot install a PIN key that is cheap to guess.
   */
  get iterations(): number {
    return this.#iterations
  }

  status(): LockStatus {
    const row = this.#row()
    if (!row) return { state: 'no_pin' }
    if (this.#ring) return { state: 'unlocked' }
    return { state: 'locked', retry_after_seconds: this.#retryAfter(row) }
  }

  keys(): KeyRing | null {
    return this.#ring
  }

  /** Seconds before the next PIN attempt is checked; 0 when no delay runs or before setup. */
  retryAfterSeconds(): number {
    const row = this.#row()
    return row ? this.#retryAfter(row) : 0
  }

  /** Also cancels any unlock still deriving its key: that unlock will not install the ring. */
  lock(): void {
    this.#generation++
    this.#ring = null
  }

  /** First run: the profile, the lock and the member id are written in one transaction. Leaves the app locked. */
  setup(pin: string, profile: ProfileInput): Promise<void> {
    return this.#serial(async () => {
      if (!isValidPin(pin)) throw new LocalError(422, 'validation_failed', 'Some fields need attention.', { pin: [PIN_MESSAGE] })
      if (this.#row()) throw alreadySetUp()
      // PBKDF2 is slow and async; the transaction below is synchronous, so the key is made first.
      const { wrapped } = await createKeyRing(pin, this.#iterations)
      const stamp = this.#now().toISOString()
      this.#db.transaction(() => {
        if (this.#row()) throw alreadySetUp()
        this.#db.exec(
          `INSERT INTO profile (id, display_name, time_zone, locale, currency, week_start, units, show_streaks,
             visible_modules, version, created_at, updated_at)
           VALUES ('me', ?, ?, ?, ?, 1, 'metric', 1, ?, 1, ?, ?)`,
          [profile.display_name, deviceTimeZone(), deviceLocale(), profile.currency, JSON.stringify(ALL_MODULES), stamp, stamp],
        )
        this.#db.exec(
          `INSERT INTO lock (id, salt, iterations, wrapped_key, wrap_iv, failed_attempts, locked_until)
           VALUES ('lock', ?, ?, ?, ?, 0, NULL)`,
          [wrapped.salt, wrapped.iterations, wrapped.wrappedKey, wrapped.wrapIv],
        )
        this.#db.exec("INSERT INTO app_settings (key, value) VALUES ('member_id', ?)", [crypto.randomUUID()])
      })
    })
  }

  /**
   * Applies the delay rule. While a delay runs the attempt is refused without checking the PIN and without counting.
   * Already unlocked: stays unlocked without checking.
   */
  unlock(pin: string): Promise<LockStatus> {
    // Read at call time: a lock() after this call, even before the queued attempt starts, cancels it.
    const generation = this.#generation
    return this.#serial(async (): Promise<LockStatus> => {
      const row = this.#row()
      if (!row) return { state: 'no_pin' }
      if (this.#ring) return { state: 'unlocked' }
      const wait = this.#retryAfter(row)
      if (wait > 0) return { state: 'locked', retry_after_seconds: wait }

      const ring = await unwrapKeyRing(pin, toWrapped(row))
      if (!ring) return { state: 'locked', retry_after_seconds: this.#recordFailure() }
      this.#clearFailures()
      // lock() ran after this call (for example auto-lock while the key was derived): the PIN was right, but stay locked.
      if (generation !== this.#generation) return { state: 'locked', retry_after_seconds: 0 }
      this.#ring = ring
      return { state: 'unlocked' }
    })
  }

  /**
   * Needs the unlocked service. `false` when `current` is wrong or a delay is running; a wrong `current` counts as a
   * failed attempt under the same delay rule as unlock, so the PIN cannot be guessed through this path either.
   */
  changePin(current: string, next: string): Promise<boolean> {
    // Read at call time, as unlock does: a lock() after this call (auto-lock, Lock now, or a backup import, which
    // locks before it replaces the data) refuses the change.
    const generation = this.#generation
    return this.#serial(async () => {
      if (!isValidPin(next)) throw new LocalError(422, 'validation_failed', 'Some fields need attention.', { new_pin: [PIN_MESSAGE] })
      const ring = this.#ring
      const row = this.#row()
      if (!ring || !row) throw new LocalError(423, 'locked', 'Unlock Life OS first.')
      if (this.#retryAfter(row) > 0) return false

      const wrapped = await rewrap(ring, current, next, toWrapped(row), this.#iterations)
      // Locked while the keys were derived: the lock row may no longer be the one `ring` belongs to (a restore puts
      // the backup's in its place), so write nothing.
      if (generation !== this.#generation) throw new LocalError(423, 'locked', 'Unlock Life OS first.')
      if (!wrapped) {
        this.#recordFailure()
        return false
      }
      this.#db.exec(
        `UPDATE lock SET salt = ?, iterations = ?, wrapped_key = ?, wrap_iv = ?, failed_attempts = 0, locked_until = NULL
         WHERE id = 'lock'`,
        [wrapped.salt, wrapped.iterations, wrapped.wrappedKey, wrapped.wrapIv],
      )
      return true
    })
  }

  #serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task)
    this.#queue = run.catch(() => undefined)
    return run
  }

  #row(): LockRow | undefined {
    return this.#db.get<LockRow>(
      "SELECT salt, iterations, wrapped_key, wrap_iv, failed_attempts, locked_until FROM lock WHERE id = 'lock'",
    )
  }

  /**
   * Seconds left before the next attempt. A wait longer than the stored count allows means the clock moved back
   * since the failure: `locked_until` is moved to now + the allowed delay, so the wait never exceeds the rule
   * (at most 900 s) and still counts down.
   */
  #retryAfter(row: Pick<LockRow, 'failed_attempts' | 'locked_until'>): number {
    if (!row.locked_until) return 0
    const now = this.#now().getTime()
    const remaining = Date.parse(row.locked_until) - now
    if (!(remaining > 0)) return 0
    const allowed = delayAfter(Number(row.failed_attempts))
    if (remaining > allowed * 1000) {
      const until = allowed > 0 ? new Date(now + allowed * 1000).toISOString() : null
      this.#db.exec("UPDATE lock SET locked_until = ? WHERE id = 'lock'", [until])
      return allowed
    }
    return Math.ceil(remaining / 1000)
  }

  /** Counts one wrong PIN and returns the delay it starts, in seconds. */
  #recordFailure(): number {
    return this.#db.transaction(() => {
      const current = this.#db.get<{ failed_attempts: number }>("SELECT failed_attempts FROM lock WHERE id = 'lock'")
      const failures = Number(current?.failed_attempts ?? 0) + 1
      const delay = delayAfter(failures)
      const until = delay > 0 ? new Date(this.#now().getTime() + delay * 1000).toISOString() : null
      this.#db.exec("UPDATE lock SET failed_attempts = ?, locked_until = ? WHERE id = 'lock'", [failures, until])
      return delay
    })
  }

  #clearFailures(): void {
    this.#db.exec("UPDATE lock SET failed_attempts = 0, locked_until = NULL WHERE id = 'lock'")
  }
}

const alreadySetUp = () => new LocalError(409, 'already_set_up', 'Life OS is already set up on this device.')

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function deviceLocale(): string {
  return globalThis.navigator?.language || 'en'
}
