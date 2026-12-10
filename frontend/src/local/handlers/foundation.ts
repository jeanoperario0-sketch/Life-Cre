import { z } from 'zod'
import { isValidPin } from '../crypto/keys'
import type { Database } from '../db/database'
import { LocalError, noContent, ok, validate } from '../errors'
import type { LockService } from '../lock/lock-service'
import type { LocalRouter } from '../router'

export interface FoundationDeps {
  db: Database
  lock: LockService
}

/**
 * Routes that answer while Life OS is locked, as `METHOD /pattern`. Everything else is 423 `locked` until the PIN
 * unlocks the key ring. Erase is here so a forgotten PIN never traps the member; it needs the typed confirmation.
 */
export const UNLOCKED_ROUTES = new Set<string>([
  'GET /local/lock',
  'POST /local/lock/setup',
  'POST /local/lock/unlock',
  'POST /local/erase',
])

export const AUTO_LOCK_CHOICES = [1, 5, 15, 30] as const
const DEFAULT_AUTO_LOCK = 5
const DEFAULT_DISPLAY_NAME = 'You'
const PIN_MESSAGE = 'Use 6 to 12 digits.'

const isCurrency = (code: string) => {
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: code })
    return true
  } catch {
    return false
  }
}

const setupBody = z.object({
  pin: z.string().refine(isValidPin, PIN_MESSAGE),
  display_name: z.string().trim().max(80, 'Use 80 characters or fewer.').optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, 'Choose a currency, like PHP.')
    .refine(isCurrency, 'Choose a currency, like PHP.'),
})
const unlockBody = z.object({ pin: z.string() })
const changeBody = z.object({ current_pin: z.string(), new_pin: z.string() })
const autoLockBody = z.object({
  minutes: z
    .number()
    .refine((m) => (AUTO_LOCK_CHOICES as readonly number[]).includes(m), 'Choose 1, 5, 15 or 30 minutes.'),
})
const patchMeBody = z.strictObject({ show_streaks: z.boolean(), version: z.number().int().min(1) })

interface ProfileRow {
  display_name: string
  time_zone: string
  locale: string
  currency: string
  week_start: number
  units: string
  show_streaks: number
  visible_modules: string
  version: number
}

const fieldError = (field: string, message: string) =>
  new LocalError(422, 'validation_failed', 'Some fields need attention.', { [field]: [message] })

function autoLockMinutes(db: Database): number {
  const row = db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'auto_lock_minutes'")
  const minutes = Number(row?.value)
  return (AUTO_LOCK_CHOICES as readonly number[]).includes(minutes) ? minutes : DEFAULT_AUTO_LOCK
}

function minorUnit(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
}

function readMe(db: Database) {
  const row = db.get<ProfileRow>(
    `SELECT display_name, time_zone, locale, currency, week_start, units, show_streaks, visible_modules, version
     FROM profile WHERE id = 'me'`,
  )
  const memberId = db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'member_id'")?.value
  if (!row || !memberId) throw new LocalError(404, 'not_found', "We couldn't find that.")
  return {
    id: memberId,
    email: null,
    display_name: row.display_name,
    state: 'active',
    email_verified: true,
    time_zone: row.time_zone,
    locale: row.locale,
    currency: row.currency,
    currency_minor_unit: minorUnit(row.currency),
    week_start: Number(row.week_start),
    theme: 'system',
    units: row.units,
    show_streaks: Number(row.show_streaks) === 1,
    visible_modules: JSON.parse(row.visible_modules) as string[],
    two_factor_enabled: false,
    version: Number(row.version),
  }
}

/** YYYY-MM-DD of `now` in `timeZone`; falls back to UTC when the stored zone is unknown to this browser. */
function localDate(now: Date, timeZone: string): string {
  let format: Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    format = new Intl.DateTimeFormat('en', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' })
  }
  const part = (type: string) => format.formatToParts(now).find((p) => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}

export function registerFoundationRoutes(router: LocalRouter, { db, lock }: FoundationDeps): void {
  router.guard((key, ctx) => {
    if (!ctx.keys && !UNLOCKED_ROUTES.has(key)) throw new LocalError(423, 'locked', 'Life OS is locked.')
  })

  const lockStatus = () => ok({ ...lock.status(), auto_lock_minutes: autoLockMinutes(db) })

  router.register('GET', '/local/lock', lockStatus)

  router.register('POST', '/local/lock/setup', async (ctx) => {
    const body = validate(setupBody, ctx.body)
    await lock.setup(body.pin, { display_name: body.display_name || DEFAULT_DISPLAY_NAME, currency: body.currency })
    return noContent()
  })

  router.register('POST', '/local/lock/unlock', async (ctx) => {
    const { pin } = validate(unlockBody, ctx.body)
    // Checked here so a malformed PIN never counts as an attempt.
    if (!isValidPin(pin)) throw fieldError('pin', PIN_MESSAGE)
    const status = await lock.unlock(pin)
    return ok({ ...status, auto_lock_minutes: autoLockMinutes(db) })
  })

  router.register('POST', '/local/lock/lock', () => {
    lock.lock()
    return noContent()
  })

  router.register('POST', '/local/lock/change', async (ctx) => {
    const body = validate(changeBody, ctx.body)
    if (!isValidPin(body.new_pin)) throw fieldError('new_pin', PIN_MESSAGE)
    if (!isValidPin(body.current_pin)) throw fieldError('current_pin', "That isn't your current PIN.")
    if (await lock.changePin(body.current_pin, body.new_pin)) return noContent()
    const wait = lock.retryAfterSeconds()
    throw fieldError('current_pin', wait > 0 ? `Too many tries. Try again in ${waitText(wait)}.` : "That isn't your current PIN.")
  })

  router.register('PUT', '/local/settings/auto-lock', (ctx) => {
    const { minutes } = validate(autoLockBody, ctx.body)
    db.exec(
      "INSERT INTO app_settings (key, value) VALUES ('auto_lock_minutes', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      [String(minutes)],
    )
    return noContent()
  })

  router.register('GET', '/me', () => ok(readMe(db)))

  router.register('PATCH', '/me', (ctx) => {
    const body = validate(patchMeBody, ctx.body)
    return db.transaction(() => {
      const current = readMe(db)
      if (current.version !== body.version) {
        throw new LocalError(409, 'version_conflict', 'This changed somewhere else. Check it and try again.', undefined, current)
      }
      db.exec("UPDATE profile SET show_streaks = ?, version = version + 1, updated_at = ? WHERE id = 'me'", [
        body.show_streaks ? 1 : 0,
        ctx.now.toISOString(),
      ])
      return ok(readMe(db))
    })
  })

  router.register('GET', '/dashboard/today', (ctx) => {
    const timeZone = readMe(db).time_zone
    // Each later feature fills its own section; null means "not on this device yet".
    return ok({
      local_date: localDate(ctx.now, timeZone),
      time_zone: timeZone,
      habits: null,
      plan: null,
      mood: null,
      water: null,
      journal: null,
      money: null,
    })
  })

  // Notifications arrive in a later plan; until then the inbox is empty.
  router.register('GET', '/notifications/unread-count', () => ok({ count: 0 }))
  router.register('GET', '/notifications', (ctx) => {
    const perPage = Number(ctx.query.get('per_page')) || 25
    return ok([], { next_cursor: null, per_page: perPage })
  })
  router.register('POST', '/notifications/read-all', () => noContent())
}
