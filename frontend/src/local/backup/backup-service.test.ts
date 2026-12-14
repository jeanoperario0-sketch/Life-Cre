import { describe, expect, it } from 'vitest'
import { DatabaseBusyError, openMemoryDatabase, type Database } from '../db/database'
import { MIGRATIONS, memorySnapshots, migrate, schemaVersion, type Migration } from '../db/migrations'
import { LockService } from '../lock/lock-service'
import { PBKDF2_ITERATIONS } from '../crypto/keys'
import { LocalRouter } from '../router'
import { registerRoutes } from '../routes'
import { startLocalClient, type LocalClient } from '../client'
import { fakeWorker } from '../fake-worker'
import type { HttpMethod } from '@/services/api-client'
import { encodeBackup, readHeader } from './backup-format'
import { reminderDue } from './backup-service'

const DAY = 86_400_000
const BACKUP_TOO_NEW = 'This backup is from a newer version of Life OS. Update the app, then try again.'
const NOT_BACKUP = "This file isn't a Life OS backup."
const DAMAGED = 'This backup file is damaged or incomplete.'
const WRONG_PIN = "That PIN doesn't open this backup. Use the PIN you had when you made it."

/**
 * `failImportsAfter`: importBytes works that many times, then throws (an OPFS write failing).
 * `failImportsAt`: these importBytes calls (1-based) throw; the others work.
 */
async function device({
  pin = '111111',
  name = 'Sam',
  migrations = MIGRATIONS,
  failImportsAfter,
  failImportsAt = [],
  iterations = 1_000,
}: { pin?: string; name?: string; migrations?: Migration[]; failImportsAfter?: number; failImportsAt?: number[]; iterations?: number } = {}) {
  const real = await openMemoryDatabase()
  const imports = { count: 0 }
  const db: Database = {
    ...real,
    importBytes(bytes) {
      imports.count++
      if (failImportsAfter !== undefined && imports.count > failImportsAfter) throw new Error('The OPFS write failed.')
      if (failImportsAt.includes(imports.count)) throw new Error('The OPFS write failed.')
      real.importBytes(bytes)
    },
  }
  await migrate(db, memorySnapshots(), migrations)
  const importCopy = memorySnapshots()
  const snaps = memorySnapshots()
  const clock = { now: new Date('2026-12-10T08:00:00.000Z') }
  const lock = new LockService(db, () => clock.now, iterations === PBKDF2_ITERATIONS ? undefined : { iterations })
  const router = new LocalRouter()
  const erased = { count: 0 }
  registerRoutes(router, {
    db,
    lock,
    snapshots: snaps,
    importCopy,
    erase: async () => {
      erased.count++
    },
    migrations,
  })
  const call = (method: HttpMethod, path: string, body?: unknown) =>
    router.dispatch({ method, path, body }, { db, now: clock.now, keys: lock.keys() })
  expect((await call('POST', '/local/lock/setup', { pin, display_name: name, currency: 'PHP' })).status).toBe(204)
  expect((await call('POST', '/local/lock/unlock', { pin })).status).toBe(200)
  db.exec('CREATE TABLE test_rows (note TEXT NOT NULL) STRICT')
  db.exec('INSERT INTO test_rows (note) VALUES (?), (?)', [`${name} one`, `${name} two`])
  const rows = () => db.all<{ note: string }>('SELECT note FROM test_rows ORDER BY note').map((r) => r.note)
  return { db, lock, clock, call, rows, erased, pin, importCopy, snaps, imports, migrations }
}

const data = <T = Record<string, unknown>>(res: { json: unknown }) => (res.json as { data: T }).data
const error = (res: { json: unknown }) => (res.json as { error: { code: string; message: string; fields?: unknown } }).error

async function exportFrom(d: Awaited<ReturnType<typeof device>>) {
  const res = await d.call('POST', '/local/backup/export')
  expect(res.status).toBe(200)
  return data<{ file_name: string; bytes: Uint8Array }>(res)
}

/** Proves device `d` still holds its own data, unlocked, with its own PIN. */
async function untouched(d: Awaited<ReturnType<typeof device>>, name: string) {
  expect(d.rows()).toEqual([`${name} one`, `${name} two`])
  expect(data(await d.call('GET', '/me'))).toMatchObject({ display_name: name })
  expect(d.lock.status()).toEqual({ state: 'unlocked' })
}

async function expectImportRefused(d: Awaited<ReturnType<typeof device>>, file: Uint8Array, pin: string, code: string, message: string) {
  const res = await d.call('POST', '/local/backup/import', { file, pin })
  expect(res.status).toBe(422)
  expect(error(res)).toEqual({ code, message })
}

describe('backup export', () => {
  it('returns a dated .lifeos file and records the backup time', async () => {
    const a = await device()
    const file = await exportFrom(a)
    expect(file.file_name).toMatch(/^life-os-backup-\d{4}-\d{2}-\d{2}\.lifeos$/)
    expect(file.bytes).toBeInstanceOf(Uint8Array)
    const header = readHeader(file.bytes)
    expect(header).toMatchObject({ format: 1, schema_version: 1, created_at: '2026-12-10T08:00:00.000Z', kdf: { iterations: 1_000 } })
    expect(typeof header.app_version).toBe('string')
    expect(data(await a.call('GET', '/local/backup/status'))).toEqual({ last_backup_at: '2026-12-10T08:00:00.000Z', reminder_due: false })
  })
})

describe('backup import', () => {
  it('restores the rows into another device; the backup PIN opens it and the old PIN does not', async () => {
    const a = await device({ pin: '111111', name: 'Sam' })
    a.db.exec("INSERT INTO app_settings (key, value) VALUES ('auto_lock_minutes', '15')")
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    b.clock.now = new Date('2026-12-20T08:00:00.000Z')

    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(204)
    // The old key ring has left memory: the device is locked until the backup's PIN is entered.
    expect(b.lock.status()).toEqual({ state: 'locked', retry_after_seconds: 0 })
    expect((await b.call('GET', '/me')).status).toBe(423)
    expect(await b.lock.unlock('222222')).toMatchObject({ state: 'locked' })
    expect(await b.lock.unlock('111111')).toEqual({ state: 'unlocked' })

    expect(b.rows()).toEqual(['Sam one', 'Sam two'])
    expect(data(await b.call('GET', '/me'))).toMatchObject({ display_name: 'Sam' })
    expect(b.db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'auto_lock_minutes'")?.value).toBe('15')
    // The restored data is the backup, so the backup counts as the last one.
    expect(data(await b.call('GET', '/local/backup/status'))).toMatchObject({ last_backup_at: '2026-12-10T08:00:00.000Z' })
  })

  it('starts the wrong-PIN count afresh after a restore', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    expect((await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(204)
    expect(b.db.get('SELECT failed_attempts, locked_until FROM lock')).toEqual({ failed_attempts: 0, locked_until: null })
  })

  it('refuses a wrong PIN and leaves the current data untouched', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    await expectImportRefused(b, file.bytes, '222222', 'wrong_pin', WRONG_PIN)
    await expectImportRefused(b, file.bytes, 'abc', 'wrong_pin', WRONG_PIN)
    await untouched(b, 'Kai')
  })

  it('refuses a backup from a newer schema before asking for the key, data untouched', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const header = readHeader(file.bytes)
    const tooNew = await encodeBackup({ ...header, schema_version: 999 }, a.lock.keys()!, [{ name: 'database.sqlite3', bytes: a.db.exportBytes() }])
    const b = await device({ pin: '222222', name: 'Kai' })
    // Even with a wrong PIN the version is what the member hears about.
    await expectImportRefused(b, tooNew, '000000', 'backup_too_new', BACKUP_TOO_NEW)
    await untouched(b, 'Kai')
  })

  it('refuses a database newer than the app even when the header says otherwise, data untouched', async () => {
    const a = await device()
    a.db.exec('PRAGMA user_version = 999')
    const file = await exportFrom(a)
    expect(readHeader(file.bytes).schema_version).toBe(999)
    const lying = await encodeBackup({ ...readHeader(file.bytes), schema_version: 1 }, a.lock.keys()!, [
      { name: 'database.sqlite3', bytes: a.db.exportBytes() },
    ])
    const b = await device({ pin: '222222', name: 'Kai' })
    await expectImportRefused(b, lying, '111111', 'backup_too_new', BACKUP_TOO_NEW)
    await untouched(b, 'Kai')
  })

  it('refuses a file that is not a backup, cut short, or changed, data untouched', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })

    await expectImportRefused(b, crypto.getRandomValues(new Uint8Array(2_048)), '111111', 'not_backup', NOT_BACKUP)
    const cutHeader = file.bytes.slice(0, 40)
    await expectImportRefused(b, cutHeader, '111111', 'truncated', DAMAGED)
    const cutBody = file.bytes.slice(0, file.bytes.byteLength - 100)
    await expectImportRefused(b, cutBody, '111111', 'damaged', DAMAGED)
    const flipped = file.bytes.slice()
    flipped[flipped.byteLength - 500]! ^= 0x80
    await expectImportRefused(b, flipped, '111111', 'damaged', DAMAGED)
    await untouched(b, 'Kai')
  })

  it('refuses a backup without a database entry, data untouched', async () => {
    const a = await device()
    const header = readHeader((await exportFrom(a)).bytes)
    const noDb = await encodeBackup(header, a.lock.keys()!, [{ name: 'files/a.jpg', bytes: new Uint8Array([1]) }])
    const b = await device({ pin: '222222', name: 'Kai' })
    await expectImportRefused(b, noDb, '111111', 'damaged', DAMAGED)
    await untouched(b, 'Kai')
  })

  it('runs the newer migrations on a backup from schema 1', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const newer: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'extra', sql: 'CREATE TABLE extra_test (id INTEGER PRIMARY KEY) STRICT;' }]
    const b = await device({ pin: '222222', name: 'Kai', migrations: newer })
    expect(schemaVersion(b.db)).toBe(MIGRATIONS.length + 1)

    expect((await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(204)
    expect(schemaVersion(b.db)).toBe(MIGRATIONS.length + 1)
    expect(b.db.get("SELECT name FROM sqlite_master WHERE name = 'extra_test'")).toEqual({ name: 'extra_test' })
    expect(b.rows()).toEqual(['Sam one', 'Sam two'])
  })

  it('puts the current data back when a migration of the backup fails', async () => {
    const a = await device()
    a.db.exec('CREATE TABLE clash_marker (x TEXT) STRICT')
    const file = await exportFrom(a)
    // Runs on a fresh device, but fails on the backup, which already has clash_marker.
    const failing: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'clash', sql: 'CREATE TABLE clash_marker (x TEXT) STRICT;' }]
    const b = await device({ pin: '222222', name: 'Kai', migrations: failing })
    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(422)
    expect(error(res).code).toBe('damaged')
    expect(b.rows()).toEqual(['Kai one', 'Kai two'])
    expect(schemaVersion(b.db)).toBe(MIGRATIONS.length + 1)
    // The import had to lock before replacing the data; the device's own PIN still opens it.
    expect(await b.lock.unlock('222222')).toEqual({ state: 'unlocked' })
    await untouched(b, 'Kai')
  })

  it('validates the request body', async () => {
    const b = await device()
    const res = await b.call('POST', '/local/backup/import', { pin: '111111' })
    expect(res.status).toBe(422)
    expect(error(res)).toMatchObject({ code: 'validation_failed', fields: { file: ['Choose a backup file.'] } })
  })
})

const RESTORE_INCOMPLETE = "The restore didn't finish. Life OS is putting your data back."

/** The rows a database file holds, read from a scratch copy. */
async function rowsIn(bytes: Uint8Array) {
  const scratch = await openMemoryDatabase()
  scratch.importBytes(bytes)
  return scratch.all<{ note: string }>('SELECT note FROM test_rows ORDER BY note').map((r) => r.note)
}

describe('key-derivation floor on restore', () => {
  it('a device with the production lock refuses a backup whose PIN key uses fewer than 600,000 iterations, data untouched', async () => {
    // The production lock service: no test option, so the shipped iteration count.
    const b = await device({ pin: '222222', name: 'Kai', iterations: PBKDF2_ITERATIONS })
    expect(b.lock.iterations).toBe(PBKDF2_ITERATIONS)
    expect(PBKDF2_ITERATIONS).toBe(600_000)
    const weak = await exportFrom(await device({ pin: '111111', name: 'Sam', iterations: 1_000 }))
    expect(readHeader(weak.bytes).kdf.iterations).toBe(1_000)

    await expectImportRefused(b, weak.bytes, '111111', 'not_backup', NOT_BACKUP)
    const inspect = await b.call('POST', '/local/backup/inspect', { file: weak.bytes })
    expect(inspect.status).toBe(422)
    expect(error(inspect)).toEqual({ code: 'not_backup', message: NOT_BACKUP })
    await untouched(b, 'Kai')
  })

  it('accepts a backup at the device\'s own iteration count (tests use a small one through a test-only option)', async () => {
    const a = await device({ pin: '111111', name: 'Sam', iterations: 2_000 })
    const file = await exportFrom(a)
    const fewer = await device({ pin: '222222', name: 'Kai', iterations: 2_001 })
    await expectImportRefused(fewer, file.bytes, '111111', 'not_backup', NOT_BACKUP)
    const same = await device({ pin: '222222', name: 'Kai', iterations: 2_000 })
    expect((await same.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(204)
  })
})

describe('durable copy of the current data during import', () => {
  it('saves the current data durably before replacing it, and deletes the copy once the import has finished', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    const saved: Uint8Array[] = []
    const save = b.importCopy.save
    b.importCopy.save = async (bytes) => {
      // At save time the device must still hold its own data.
      expect(b.rows()).toEqual(['Kai one', 'Kai two'])
      saved.push(bytes)
      await save(bytes)
    }
    expect((await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(204)
    expect(saved).toHaveLength(1)
    expect(await rowsIn(saved[0]!)).toEqual(['Kai one', 'Kai two'])
    expect(await b.importCopy.load()).toBeNull()
  })

  it('deletes the copy after a failure that was rolled back', async () => {
    const a = await device()
    a.db.exec('CREATE TABLE clash_marker (x TEXT) STRICT')
    const file = await exportFrom(a)
    const failing: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'clash', sql: 'CREATE TABLE clash_marker (x TEXT) STRICT;' }]
    const b = await device({ pin: '222222', name: 'Kai', migrations: failing })
    expect((await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(422)
    expect(await b.importCopy.load()).toBeNull()
  })

  it('refuses before touching anything when the copy cannot be saved', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    b.importCopy.save = async () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(507)
    expect(error(res).code).toBe('storage_full')
    // Locked before the copy was taken; the device's own PIN still opens its unchanged data.
    expect(b.lock.status()).toMatchObject({ state: 'locked' })
    expect(await b.lock.unlock('222222')).toEqual({ state: 'unlocked' })
    await untouched(b, 'Kai')
  })

  it('answers restore_incomplete, never "unchanged", and keeps the copy when the rollback fails', async () => {
    const a = await device()
    a.db.exec('CREATE TABLE clash_marker (x TEXT) STRICT')
    const file = await exportFrom(a)
    const failing: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'clash', sql: 'CREATE TABLE clash_marker (x TEXT) STRICT;' }]
    // The first import (the backup) works; every later one fails, so neither migrate nor the rollback can put data back.
    const b = await device({ pin: '222222', name: 'Kai', migrations: failing, failImportsAfter: 1 })
    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(500)
    expect(error(res)).toEqual({ code: 'restore_incomplete', message: RESTORE_INCOMPLETE })
    const copy = await b.importCopy.load()
    expect(copy).not.toBeNull()
    expect(await rowsIn(copy!)).toEqual(['Kai one', 'Kai two'])
    expect(b.lock.status()).toMatchObject({ state: 'locked' })
  })
})

/** Starts a host on `d`'s database and stores, as the next app start would, and waits until it settles. */
async function restart(d: Awaited<ReturnType<typeof device>>) {
  const client = startLocalClient(() => fakeWorker({ open: async () => d.db, snapshots: () => d.snaps, importCopy: () => d.importCopy, migrations: d.migrations }))
  for (let i = 0; i < 200 && client.state().kind === 'starting'; i++) await new Promise((r) => setTimeout(r, 5))
  return client
}

describe('rollback and the backup\'s pre-migration copy', () => {
  /** A backup from schema 1 into an app whose newer migration fails on it. */
  async function olderBackupThatFailsToMigrate(options: { failImportsAt?: number[] } = {}) {
    const a = await device()
    a.db.exec('CREATE TABLE clash_marker (x TEXT) STRICT')
    const file = await exportFrom(a)
    const failing: Migration[] = [...MIGRATIONS, { version: MIGRATIONS.length + 1, name: 'clash', sql: 'CREATE TABLE clash_marker (x TEXT) STRICT;' }]
    const b = await device({ pin: '222222', name: 'Kai', migrations: failing, ...options })
    b.imports.count = 0
    return { file, b }
  }

  it('deletes the snapshot migrate left behind before the pre-import copy, so the next start keeps the member\'s data', async () => {
    // Call 1 imports the backup; call 2 is migrate putting its snapshot back, which fails and leaves the snapshot.
    const { file, b } = await olderBackupThatFailsToMigrate({ failImportsAt: [2] })
    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(422)
    expect(b.rows()).toEqual(['Kai one', 'Kai two'])
    expect(await b.snaps.load()).toBeNull()
    expect(await b.importCopy.load()).toBeNull()

    const client = await restart(b)
    expect(client.state()).toMatchObject({ kind: 'ready', importRestored: false, migration: { status: 'current' } })
    expect(b.rows()).toEqual(['Kai one', 'Kai two'])
  })

  it('answers restore_incomplete and keeps the pre-import copy when the snapshot cannot be deleted', async () => {
    const { file, b } = await olderBackupThatFailsToMigrate({ failImportsAt: [2] })
    b.snaps.clear = async () => {
      throw new Error('The OPFS delete failed.')
    }
    const res = await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    expect(res.status).toBe(500)
    expect(error(res)).toEqual({ code: 'restore_incomplete', message: RESTORE_INCOMPLETE })
    const copy = await b.importCopy.load()
    expect(copy).not.toBeNull()
    expect(await rowsIn(copy!)).toEqual(['Kai one', 'Kai two'])
  })
})

describe('a copy that was not written completely', () => {
  const garbage = () => new Uint8Array(4_096).fill(7)

  it('clears a partial pre-import file when saving it fails', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const b = await device({ pin: '222222', name: 'Kai' })
    const inner = b.importCopy.save
    b.importCopy.save = async () => {
      await inner(new Uint8Array(0)) // the file was created, then the write failed
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    }
    expect((await b.call('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })).status).toBe(507)
    expect(await b.importCopy.load()).toBeNull()
  })

  for (const [store, bytes] of [
    ['pre-import', new Uint8Array(0)],
    ['pre-import', garbage()],
    ['pre-migration', new Uint8Array(0)],
    ['pre-migration', garbage()],
  ] as const) {
    it(`ignores and clears a ${bytes.byteLength === 0 ? 'zero-byte' : 'garbage'} ${store} copy at start`, async () => {
      const d = await device({ name: 'Kai' })
      await (store === 'pre-import' ? d.importCopy : d.snaps).save(bytes)
      const client = await restart(d)
      expect(client.state()).toMatchObject({ kind: 'ready', importRestored: false, migration: { status: 'current' } })
      expect(d.rows()).toEqual(['Kai one', 'Kai two'])
      expect(await d.importCopy.load()).toBeNull()
      expect(await d.snaps.load()).toBeNull()
    })
  }
})

describe('while a restore is running', () => {
  it('refuses erase and unlock with restore_running, then the import finishes and erase works', async () => {
    const a = await device({ pin: '111111', name: 'Sam' })
    const file = await exportFrom(a)

    const stored = await openMemoryDatabase()
    const inner = memorySnapshots()
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    let saving = false
    const importCopy = {
      ...inner,
      save: async (bytes: Uint8Array) => {
        saving = true
        await held
        await inner.save(bytes)
      },
    }
    const wipes: string[] = []
    const client = startLocalClient(() =>
      fakeWorker({
        open: async () => stored,
        snapshots: memorySnapshots,
        importCopy: () => importCopy,
        lockOptions: { iterations: 1_000 },
        wipe: async () => {
          wipes.push('wiped')
        },
      }),
    )
    for (let i = 0; i < 200 && client.state().kind !== 'ready'; i++) await new Promise((r) => setTimeout(r, 5))
    const send = (method: HttpMethod, path: string, body?: unknown) => client.request({ method, path, body })
    expect((await send('POST', '/local/lock/setup', { pin: '222222', display_name: 'Kai', currency: 'PHP' })).status).toBe(204)
    expect((await send('POST', '/local/lock/unlock', { pin: '222222' })).status).toBe(200)

    const importing = send('POST', '/local/backup/import', { file: file.bytes, pin: '111111' })
    for (let i = 0; i < 200 && !saving; i++) await new Promise((r) => setTimeout(r, 5))
    expect(saving).toBe(true)

    const running = { code: 'restore_running', message: 'A restore is running. Wait for it to finish.' }
    const erase = await send('POST', '/local/erase', { confirm: 'ERASE' })
    expect(erase.status).toBe(409)
    expect(error(erase)).toEqual(running)
    const unlock = await send('POST', '/local/lock/unlock', { pin: '222222' })
    expect(unlock.status).toBe(409)
    expect(error(unlock)).toEqual(running)
    expect(wipes).toEqual([])

    release()
    expect((await importing).status).toBe(204)
    expect(data(await send('POST', '/local/lock/unlock', { pin: '111111' }))).toMatchObject({ state: 'unlocked' })
    expect((await send('POST', '/local/erase', { confirm: 'ERASE' })).status).toBe(204)
    expect(wipes).toEqual(['wiped'])
  })
})

describe('a restore runs alone', () => {
  /** A device in a fake worker whose import holds while saving the pre-import copy, until `release()`. */
  async function heldImport({ iterations = 1_000 } = {}) {
    const a = await device({ pin: '111111', name: 'Sam', iterations })
    const file = await exportFrom(a)
    const stored = await openMemoryDatabase()
    const inner = memorySnapshots()
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    const saves: Uint8Array[] = []
    const importCopy = {
      ...inner,
      save: async (bytes: Uint8Array) => {
        saves.push(bytes.slice())
        await held
        await inner.save(bytes)
      },
    }
    const client = startLocalClient(() =>
      fakeWorker({ open: async () => stored, snapshots: memorySnapshots, importCopy: () => importCopy, lockOptions: { iterations } }),
    )
    for (let i = 0; i < 200 && client.state().kind !== 'ready'; i++) await new Promise((r) => setTimeout(r, 5))
    const send = (method: HttpMethod, path: string, body?: unknown) => client.request({ method, path, body })
    expect((await send('POST', '/local/lock/setup', { pin: '222222', display_name: 'Kai', currency: 'PHP' })).status).toBe(204)
    expect((await send('POST', '/local/lock/unlock', { pin: '222222' })).status).toBe(200)
    stored.exec('CREATE TABLE test_rows (note TEXT NOT NULL) STRICT')
    stored.exec("INSERT INTO test_rows (note) VALUES ('Kai one')")
    const waitForSave = async () => {
      for (let i = 0; i < 400 && saves.length === 0; i++) await new Promise((r) => setTimeout(r, 5))
      expect(saves.length).toBe(1)
    }
    return { file, stored, send, release, saves, inner, waitForSave }
  }

  const running = { code: 'restore_running', message: 'A restore is running. Wait for it to finish.' }

  it('refuses every request but GET /local/lock while it runs, however the path is written', async () => {
    const d = await heldImport()
    const importing = d.send('POST', '/local/backup/import', { file: d.file.bytes, pin: '111111' })
    await d.waitForSave()

    for (const [method, path] of [
      ['GET', '/me'],
      ['GET', '/local/backup/status'],
      ['PATCH', '/me'],
      ['POST', '/local/lock/lock'],
      ['POST', '/local/backup/export'],
      ['POST', '//local//erase/'],
      ['POST', '/local/lock/unlock?x=1'],
    ] as const) {
      const res = await d.send(method, path, { confirm: 'ERASE', pin: '222222', display_name: 'X' })
      expect(res.status, `${method} ${path}`).toBe(409)
      expect(error(res)).toEqual(running)
    }
    const status = await d.send('GET', '/local/lock')
    expect(status.status).toBe(200)

    d.release()
    expect((await importing).status).toBe(204)
    expect((await d.send('GET', '/local/lock')).status).toBe(200)
  })

  it('refuses a second import while the first runs; the first one\'s pre-import copy stays the member\'s data', async () => {
    const d = await heldImport()
    const own = d.stored.exportBytes()
    const first = d.send('POST', '/local/backup/import', { file: d.file.bytes, pin: '111111' })
    await d.waitForSave()

    const second = await d.send('POST', '/local/backup/import', { file: d.file.bytes, pin: '111111' })
    expect(second.status).toBe(409)
    expect(error(second)).toEqual(running)
    // Only the first import saved a copy, and it holds the member's own data.
    expect(d.saves).toHaveLength(1)
    expect(d.saves[0]).toEqual(own)

    d.release()
    expect((await first).status).toBe(204)
  })

  it('starts only after the writes already running have finished', async () => {
    // A PIN change derives two keys at this count, so it is still running when the import arrives.
    const d = await heldImport({ iterations: 200_000 })
    const order: string[] = []
    const changing = d.send('POST', '/local/lock/change', { current_pin: '222222', new_pin: '333333' }).then((res) => {
      order.push(`change ${res.status}`)
      return res
    })
    await new Promise((r) => setTimeout(r, 0))
    const importing = d.send('POST', '/local/backup/import', { file: d.file.bytes, pin: '111111' })
    await d.waitForSave()
    order.push('import saving')
    expect(order).toEqual(['change 204', 'import saving'])
    expect((await changing).status).toBe(204)

    d.release()
    expect((await importing).status).toBe(204)
    // The restored data opens with the backup's PIN: the PIN change did not write over the restored lock.
    expect(data(await d.send('POST', '/local/lock/unlock', { pin: '111111' }))).toMatchObject({ state: 'unlocked' })
  })
})

describe('start-up after an import that did not finish', () => {
  it('puts the pre-import copy back before migrating, drops the backup\'s snapshot, and says so', async () => {
    const own = await device({ name: 'Kai' })
    const ownBytes = own.db.exportBytes()
    // What the device holds after the tab was killed mid-import: the backup's data.
    const half = await device({ name: 'Sam' })
    const stored = half.db
    const importCopy = memorySnapshots()
    await importCopy.save(ownBytes)
    const snaps = memorySnapshots()
    await snaps.save(half.db.exportBytes()) // the backup's own pre-migration copy, which must not win
    const client = startLocalClient(() => fakeWorker({ open: async () => stored, snapshots: () => snaps, importCopy: () => importCopy }))
    for (let i = 0; i < 200 && client.state().kind !== 'ready'; i++) await new Promise((r) => setTimeout(r, 5))
    expect(client.state()).toMatchObject({ kind: 'ready', importRestored: true, migration: { status: 'current' } })
    expect(stored.all<{ note: string }>('SELECT note FROM test_rows ORDER BY note').map((r) => r.note)).toEqual(['Kai one', 'Kai two'])
    expect(await importCopy.load()).toBeNull()
    expect(await snaps.load()).toBeNull()
  })

  it('reports nothing when there is no copy', async () => {
    const db = await openMemoryDatabase()
    const client = startLocalClient(() => fakeWorker({ open: async () => db, snapshots: memorySnapshots }))
    for (let i = 0; i < 200 && client.state().kind !== 'ready'; i++) await new Promise((r) => setTimeout(r, 5))
    expect(client.state()).toMatchObject({ kind: 'ready', importRestored: false })
  })
})

describe('backup inspect', () => {
  it('summarises the header without a PIN', async () => {
    const a = await device()
    const file = await exportFrom(a)
    const res = await a.call('POST', '/local/backup/inspect', { file: file.bytes })
    expect(res.status).toBe(200)
    expect(data(res)).toEqual({ created_at: '2026-12-10T08:00:00.000Z', schema_version: 1, app_version: readHeader(file.bytes).app_version })
  })

  it('refuses a file that is not a backup or is too new', async () => {
    const a = await device()
    const random = await a.call('POST', '/local/backup/inspect', { file: new Uint8Array([1, 2, 3]) })
    expect(error(random)).toEqual({ code: 'not_backup', message: NOT_BACKUP })
    const header = readHeader((await exportFrom(a)).bytes)
    const tooNew = await encodeBackup({ ...header, schema_version: 999 }, a.lock.keys()!, [{ name: 'database.sqlite3', bytes: new Uint8Array(1) }])
    expect(error(await a.call('POST', '/local/backup/inspect', { file: tooNew }))).toEqual({ code: 'backup_too_new', message: BACKUP_TOO_NEW })
  })
})

describe('backup reminder', () => {
  it('is due 15 days after the last backup, not 13', async () => {
    const a = await device()
    await exportFrom(a)
    const at = a.clock.now.getTime()
    a.clock.now = new Date(at + 13 * DAY)
    expect(data(await a.call('GET', '/local/backup/status'))).toMatchObject({ reminder_due: false })
    a.clock.now = new Date(at + 15 * DAY)
    expect(data(await a.call('GET', '/local/backup/status'))).toMatchObject({ reminder_due: true })
  })

  it('without any backup, is due only when member data exists (the profile alone is not)', async () => {
    const a = await device()
    expect(data(await a.call('GET', '/local/backup/status'))).toEqual({ last_backup_at: null, reminder_due: false })
    expect(reminderDue(a.db, a.clock.now, ['test_rows'])).toBe(true)
    a.db.exec('DELETE FROM test_rows')
    expect(reminderDue(a.db, a.clock.now, ['test_rows'])).toBe(false)
  })
})

describe('locked', () => {
  it('refuses export, inspect, import and status while locked; erase still answers', async () => {
    const a = await device()
    const file = await exportFrom(a)
    a.lock.lock()
    for (const [method, path, body] of [
      ['POST', '/local/backup/export', undefined],
      ['POST', '/local/backup/inspect', { file: file.bytes }],
      ['POST', '/local/backup/import', { file: file.bytes, pin: '111111' }],
      ['GET', '/local/backup/status', undefined],
    ] as const) {
      const res = await a.call(method, path, body)
      expect(res.status, path).toBe(423)
    }
    expect((await a.call('POST', '/local/erase', { confirm: 'ERASE' })).status).toBe(204)
    expect(a.erased.count).toBe(1)
  })
})

describe('erase', () => {
  it('needs the typed confirmation ERASE', async () => {
    const a = await device()
    for (const body of [undefined, {}, { confirm: 'erase' }, { confirm: 'ERASE ' }]) {
      const res = await a.call('POST', '/local/erase', body)
      expect(res.status).toBe(422)
      expect(error(res)).toMatchObject({ code: 'validation_failed', fields: { confirm: ['Type ERASE to confirm.'] } })
    }
    expect(a.erased.count).toBe(0)
    await untouched(a, 'Sam')
  })

  it('wipes the device through the worker: the next start has no PIN', async () => {
    // Storage that survives worker restarts until it is wiped, like OPFS.
    let stored: Database | null = await openMemoryDatabase()
    await migrate(stored, memorySnapshots())
    stored.exec(
      "INSERT INTO lock (id, salt, iterations, wrapped_key, wrap_iv) VALUES ('lock', x'00', 1000, x'00', x'00')",
    )
    const wipes: string[] = []
    const deps = {
      open: async () => (stored ??= await openMemoryDatabase()),
      snapshots: memorySnapshots,
      wipe: async () => {
        wipes.push('wiped')
        stored = null
      },
    }
    const client: LocalClient = startLocalClient(() => fakeWorker(deps))
    const until = async (kind: string) => {
      for (let i = 0; i < 200 && client.state().kind !== kind; i++) await new Promise((r) => setTimeout(r, 5))
      expect(client.state().kind).toBe(kind)
    }
    await until('ready')
    expect(data(await client.request({ method: 'GET', path: '/local/lock' }))).toMatchObject({ state: 'locked' })

    expect((await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'nope' } })).status).toBe(422)
    expect(wipes).toEqual([])

    expect((await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'ERASE' } })).status).toBe(204)
    expect(wipes).toEqual(['wiped'])
    // The old worker holds no database any more.
    expect((await client.request({ method: 'GET', path: '/local/lock' })).status).toBe(503)

    client.retry()
    await until('ready')
    expect(data(await client.request({ method: 'GET', path: '/local/lock' }))).toMatchObject({ state: 'no_pin' })
  })

  it('erases a device whose database will not open; the fresh worker reaches no_pin', async () => {
    let broken = true
    const wipes: string[] = []
    const deps = {
      open: async () => {
        if (broken) throw new Error('file is not a database')
        return openMemoryDatabase()
      },
      snapshots: memorySnapshots,
      wipe: async () => {
        wipes.push('wiped')
        broken = false
      },
    }
    const client = startLocalClient(() => fakeWorker(deps))
    const until = async (kind: string) => {
      for (let i = 0; i < 200 && client.state().kind !== kind; i++) await new Promise((r) => setTimeout(r, 5))
      expect(client.state().kind).toBe(kind)
    }
    await until('failed')
    expect((await client.request({ method: 'GET', path: '/local/lock' })).status).toBe(503)

    const refused = await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'erase' } })
    expect(refused.status).toBe(422)
    expect(wipes).toEqual([])

    expect((await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'ERASE' } })).status).toBe(204)
    expect(wipes).toEqual(['wiped'])
    client.retry()
    await until('ready')
    expect(data(await client.request({ method: 'GET', path: '/local/lock' }))).toMatchObject({ state: 'no_pin' })
  })

  it('does not erase while another tab holds the database', async () => {
    const wipes: string[] = []
    const client = startLocalClient(() =>
      fakeWorker({
        open: async () => {
          throw new DatabaseBusyError()
        },
        snapshots: memorySnapshots,
        wipe: async () => {
          wipes.push('wiped')
        },
      }),
    )
    for (let i = 0; i < 200 && client.state().kind !== 'busy'; i++) await new Promise((r) => setTimeout(r, 5))
    expect(client.state().kind).toBe('busy')
    expect((await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'ERASE' } })).status).toBe(503)
    expect(wipes).toEqual([])
  })

  it('deletes both copies before the files, so a part-way failure cannot bring data back', async () => {
    const db = await openMemoryDatabase()
    await migrate(db, memorySnapshots())
    const snaps = memorySnapshots()
    const importCopy = memorySnapshots()
    const order: string[] = []
    const watch = (name: string, copy: typeof snaps) => {
      const clear = copy.clear
      copy.clear = async () => {
        order.push(name)
        await clear()
      }
    }
    watch('pre-migration', snaps)
    watch('pre-import', importCopy)
    const client = startLocalClient(() =>
      fakeWorker({
        open: async () => db,
        snapshots: () => snaps,
        importCopy: () => importCopy,
        wipe: async () => {
          order.push('files')
        },
      }),
    )
    for (let i = 0; i < 200 && client.state().kind !== 'ready'; i++) await new Promise((r) => setTimeout(r, 5))
    order.length = 0
    expect((await client.request({ method: 'POST', path: '/local/erase', body: { confirm: 'ERASE' } })).status).toBe(204)
    expect(order).toEqual(['pre-migration', 'pre-import', 'files'])
  })
})
