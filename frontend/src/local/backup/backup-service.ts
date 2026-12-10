import { APP_VERSION } from '@/lib/app-version'
import { isValidPin, unwrapKeyRing, type KeyRing, type WrappedKey } from '../crypto/keys'
import type { Database } from '../db/database'
import { MIGRATIONS, migrate, schemaVersion, type Migration, type Snapshots } from '../db/migrations'
import { LocalError, isStorageFullError, noContent, ok } from '../errors'
import type { LockService } from '../lock/lock-service'
import type { HandlerContext, LocalRouter } from '../router'
import { BackupFormatError, decodeBackup, encodeBackup, fromBase64, readHeader, toBase64, type BackupHeader } from './backup-format'

/**
 * Backup, restore and erase (worker side).
 *
 * Restore replaces the current database only after the whole file has decrypted and every check has passed; if
 * anything fails after that, the copy taken just before is put back. Nothing here logs: files hold member data.
 */

export interface BackupDeps {
  db: Database
  lock: LockService
  snapshots: Snapshots
  /** Closes the database and deletes every Life OS file on this device. */
  erase: () => Promise<void>
  migrations?: Migration[]
}

/**
 * Tables that hold member data. While there is no backup, any row in one of them makes the backup reminder due.
 * The profile alone is not member data. Each module plan adds its tables here.
 */
export const MEMBER_DATA_TABLES: string[] = []

export const DATABASE_ENTRY = 'database.sqlite3'
const REMINDER_AFTER_MS = 14 * 86_400_000
const ERASE_WORD = 'ERASE'

const MESSAGES = {
  not_backup: "This file isn't a Life OS backup.",
  truncated: 'This backup file is damaged or incomplete.',
  damaged: 'This backup file is damaged or incomplete.',
  wrong_pin: "That PIN doesn't open this backup. Use the PIN you had when you made it.",
  backup_too_new: 'This backup is from a newer version of Life OS. Update the app, then try again.',
} as const

const refuse = (code: keyof typeof MESSAGES) => new LocalError(422, code, MESSAGES[code])
const fieldError = (field: string, message: string) =>
  new LocalError(422, 'validation_failed', 'Some fields need attention.', { [field]: [message] })

/** Realm-safe: a Uint8Array that crossed a worker boundary may come from another global. */
const isBytes = (value: unknown): value is Uint8Array => Object.prototype.toString.call(value) === '[object Uint8Array]'

const asFormatError = (error: unknown): LocalError => {
  if (error instanceof LocalError) return error
  if (error instanceof BackupFormatError) return refuse(error.code)
  return refuse('damaged')
}

function lastBackupAt(db: Database): string | null {
  const value = db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'last_backup_at'")?.value
  return value && !Number.isNaN(Date.parse(value)) ? value : null
}

function setLastBackupAt(db: Database, at: string): void {
  db.exec(
    "INSERT INTO app_settings (key, value) VALUES ('last_backup_at', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    [at],
  )
}

/** Due when the last backup is older than 14 days, or when there is none and member data exists. */
export function reminderDue(db: Database, now: Date, tables: readonly string[] = MEMBER_DATA_TABLES): boolean {
  const last = lastBackupAt(db)
  if (last) return now.getTime() - Date.parse(last) > REMINDER_AFTER_MS
  return tables.some((table) => db.get(`SELECT 1 AS present FROM "${table.replaceAll('"', '""')}" LIMIT 1`) !== undefined)
}

/** `life-os-backup-YYYY-MM-DD.lifeos`, in the device's local date. */
export function backupFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `life-os-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.lifeos`
}

/** SQLite keeps `user_version` big-endian at byte 60 of the file header. null when the bytes are not SQLite. */
function sqliteUserVersion(bytes: Uint8Array): number | null {
  const magic = 'SQLite format 3\0'
  if (bytes.byteLength < 100) return null
  for (let i = 0; i < magic.length; i++) if (bytes[i] !== magic.charCodeAt(i)) return null
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(60, false)
}

function fileFrom(body: unknown): Uint8Array {
  const file = (body as { file?: unknown } | null | undefined)?.file
  if (!isBytes(file) || file.byteLength === 0) throw fieldError('file', 'Choose a backup file.')
  return file
}

function requireKeys(ctx: HandlerContext): KeyRing {
  if (!ctx.keys) throw new LocalError(423, 'locked', 'Life OS is locked.')
  return ctx.keys
}

export function registerBackupRoutes(router: LocalRouter, { db, lock, snapshots, erase, migrations = MIGRATIONS }: BackupDeps): void {
  const latest = migrations.reduce((max, m) => Math.max(max, m.version), 0)

  /** The plain header, checked for a version this app can open. */
  const headerOf = (file: Uint8Array): BackupHeader => {
    let header: BackupHeader
    try {
      header = readHeader(file)
    } catch (error) {
      throw asFormatError(error)
    }
    if (header.schema_version > latest) throw refuse('backup_too_new')
    return header
  }

  router.register('POST', '/local/backup/export', async (ctx) => {
    const ring = requireKeys(ctx)
    const row = db.get<{ salt: Uint8Array; iterations: number; wrapped_key: Uint8Array; wrap_iv: Uint8Array }>(
      "SELECT salt, iterations, wrapped_key, wrap_iv FROM lock WHERE id = 'lock'",
    )
    if (!row) throw new LocalError(423, 'locked', 'Life OS is locked.')
    // Read together with the lock row, before any await, so the file and its header match.
    const database = db.exportBytes()
    const header: BackupHeader = {
      format: 1,
      schema_version: schemaVersion(db),
      created_at: ctx.now.toISOString(),
      app_version: APP_VERSION,
      kdf: { salt: toBase64(row.salt), iterations: Number(row.iterations) },
      wrapped_key: toBase64(row.wrapped_key),
      wrap_iv: toBase64(row.wrap_iv),
    }
    const bytes = await encodeBackup(header, ring, [{ name: DATABASE_ENTRY, bytes: database }])
    setLastBackupAt(db, header.created_at)
    return ok({ file_name: backupFileName(ctx.now), bytes })
  })

  router.register('POST', '/local/backup/inspect', (ctx) => {
    requireKeys(ctx)
    const header = headerOf(fileFrom(ctx.body))
    return ok({ created_at: header.created_at, schema_version: header.schema_version, app_version: header.app_version })
  })

  router.register('POST', '/local/backup/import', async (ctx) => {
    requireKeys(ctx)
    const file = fileFrom(ctx.body)
    const pin = (ctx.body as { pin?: unknown }).pin
    if (typeof pin !== 'string' || pin === '') throw fieldError('pin', 'Enter the PIN you used for this backup.')

    // 1. Everything is checked before the current data is touched.
    const header = headerOf(file)
    let wrapped: WrappedKey
    let ring: KeyRing | null
    try {
      wrapped = {
        salt: fromBase64(header.kdf.salt),
        iterations: header.kdf.iterations,
        wrappedKey: fromBase64(header.wrapped_key),
        wrapIv: fromBase64(header.wrap_iv),
      }
      ring = isValidPin(pin) ? await unwrapKeyRing(pin, wrapped) : null
    } catch (error) {
      throw asFormatError(error)
    }
    if (!ring) throw refuse('wrong_pin')
    let database: Uint8Array | undefined
    try {
      database = (await decodeBackup(file, ring)).find((entry) => entry.name === DATABASE_ENTRY)?.bytes
    } catch (error) {
      throw asFormatError(error)
    }
    const version = database ? sqliteUserVersion(database) : null
    if (!database || version === null) throw refuse('damaged')
    if (version > latest) throw refuse('backup_too_new')

    // 2. Replace. The current key leaves memory first, so no request can write under it into the restored data.
    const previous = db.exportBytes()
    lock.lock()
    try {
      db.importBytes(database)
      const outcome = await migrate(db, snapshots, migrations)
      if (outcome.status === 'restored') throw refuse('damaged')
      db.transaction(() => {
        // The PIN that opened the backup becomes this device's PIN, with a fresh wrong-PIN count.
        db.exec(
          `INSERT INTO lock (id, salt, iterations, wrapped_key, wrap_iv, failed_attempts, locked_until)
           VALUES ('lock', ?, ?, ?, ?, 0, NULL)
           ON CONFLICT (id) DO UPDATE SET salt = excluded.salt, iterations = excluded.iterations,
             wrapped_key = excluded.wrapped_key, wrap_iv = excluded.wrap_iv, failed_attempts = 0, locked_until = NULL`,
          [wrapped.salt, wrapped.iterations, wrapped.wrappedKey, wrapped.wrapIv],
        )
        // The data now is the backup's, so that backup is the latest one.
        setLastBackupAt(db, header.created_at)
      })
    } catch (error) {
      try {
        db.importBytes(previous)
      } catch {
        // Nothing more can be done here; the first error is the one to report.
      }
      if (error instanceof LocalError || isStorageFullError(error)) throw error
      throw refuse('damaged')
    }
    return noContent()
  })

  router.register('POST', '/local/erase', async (ctx) => {
    const confirm = (ctx.body as { confirm?: unknown } | null | undefined)?.confirm
    if (confirm !== ERASE_WORD) throw fieldError('confirm', 'Type ERASE to confirm.')
    await erase()
    return noContent()
  })

  router.register('GET', '/local/backup/status', (ctx) => {
    requireKeys(ctx)
    return ok({ last_backup_at: lastBackupAt(db), reminder_due: reminderDue(db, ctx.now) })
  })
}
