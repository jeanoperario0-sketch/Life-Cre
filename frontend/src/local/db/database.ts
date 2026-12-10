import sqlite3InitModule, { type Database as Oo1Database, type Sqlite3Static } from '@sqlite.org/sqlite-wasm'

export type SqlValue = string | number | bigint | Uint8Array | null

export interface Database {
  exec(sql: string, params?: SqlValue[]): void
  all<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): T[]
  get<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): T | undefined
  /** BEGIN IMMEDIATE / COMMIT; ROLLBACK when `fn` throws. */
  transaction<T>(fn: () => T): T
  /** The whole database file. */
  exportBytes(): Uint8Array
  /** Replace the whole database file. */
  importBytes(bytes: Uint8Array): void
  close(): void
}

/** Another tab or window holds the database. */
export class DatabaseBusyError extends Error {
  constructor(message = 'The database is open in another tab or window.', options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'DatabaseBusyError'
  }
}

interface Backend {
  /** Open a fresh handle on the current database file. */
  open(): Oo1Database
  exportBytes(db: Oo1Database): Uint8Array
  /**
   * Replace the file with `bytes` and return the new handle. Closes `old` itself, at the point where that is
   * safe. If it throws, `old` is either still open or closed with the file unchanged.
   */
  replace(bytes: Uint8Array, old: Oo1Database): Oo1Database
}

// Keep a 64-bit INTEGER exact: bigint only when it does not fit a safe number.
function normalise<T>(row: T): T {
  if (row && typeof row === 'object') {
    for (const [key, value] of Object.entries(row)) {
      if (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
        ;(row as Record<string, unknown>)[key] = Number(value)
      }
    }
  }
  return row
}

function wrap(backend: Backend): Database {
  let db = backend.open()
  const bind = (params?: SqlValue[]) => (params && params.length > 0 ? params : undefined)
  const self: Database = {
    exec(sql, params) {
      db.exec({ sql, bind: bind(params) })
    },
    all<T>(sql: string, params?: SqlValue[]): T[] {
      const rows = db.exec({ sql, bind: bind(params), rowMode: 'object', returnValue: 'resultRows' }) as unknown as T[]
      return rows.map(normalise)
    },
    get<T>(sql: string, params?: SqlValue[]): T | undefined {
      return self.all<T>(sql, params)[0]
    },
    transaction<T>(fn: () => T): T {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = fn()
        db.exec('COMMIT')
        return result
      } catch (error) {
        try {
          db.exec('ROLLBACK')
        } catch {
          // The transaction may already be gone (for example after SQLITE_FULL); the original error matters.
        }
        throw error
      }
    },
    exportBytes() {
      return backend.exportBytes(db)
    },
    importBytes(bytes) {
      try {
        db = backend.replace(bytes, db)
      } catch (error) {
        // Keep this instance usable: reopen the previous file if the old handle was already closed.
        if (!db.isOpen()) db = backend.open()
        throw error
      }
    },
    close() {
      db.close()
    },
  }
  return self
}

let modulePromise: Promise<Sqlite3Static> | undefined
function loadSqlite(): Promise<Sqlite3Static> {
  modulePromise ??= sqlite3InitModule()
  return modulePromise
}

export async function openMemoryDatabase(): Promise<Database> {
  const sqlite3 = await loadSqlite()
  const { capi, wasm } = sqlite3
  const open = () => new sqlite3.oo1.DB(':memory:', 'c')
  return wrap({
    open,
    exportBytes: (db) => capi.sqlite3_js_db_export(db.pointer as number),
    replace(bytes, old) {
      const db = open()
      const pointer = wasm.allocFromTypedArray(bytes)
      const flags = capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE
      const rc = capi.sqlite3_deserialize(db.pointer as number, 'main', pointer, bytes.byteLength, bytes.byteLength, flags)
      try {
        if (rc !== 0) throw new Error(`Could not load the database file (SQLite result ${rc}).`)
        db.exec('SELECT count(*) FROM sqlite_master') // deserialize is lazy; this rejects non-database bytes
      } catch (error) {
        db.close()
        throw error
      }
      old.close()
      return db
    },
  })
}

const OPFS_FILE = '/lifeos.sqlite3'

/** True only when the pool's access handles are held elsewhere (another tab or window). */
export function isPoolBusyError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.name === 'NoModificationAllowedError') return true
  return /access ?handle|createSyncAccessHandle|\block(ed)?\b/i.test(error.message)
}

/**
 * `preserveOnInitFailure`: without it sqlite-wasm deletes the whole pool directory (the member's database) when
 * init fails for any reason. `forceReinitIfPreviouslyFailed`: lets a later attempt in the same worker try again.
 */
export const OPFS_POOL_OPTIONS = { name: 'lifeos', preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true } as const

/** The pool's OPFS directory: sqlite-wasm's default, '.' + the pool name. */
export const OPFS_POOL_DIRECTORY = `.${OPFS_POOL_OPTIONS.name}`

const isNotFound = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError'

/**
 * Worker only. Deletes the pool directory with every database file in it. Every handle on the pool must be closed
 * first. Afterwards this worker can no longer open the pool: start a fresh worker. Throws if the directory is still
 * there, since `removeVfs` itself only logs a failed removal.
 */
export async function wipeOpfsDatabase(): Promise<void> {
  const sqlite3 = await loadSqlite()
  const poolUtil = await sqlite3.installOpfsSAHPoolVfs(OPFS_POOL_OPTIONS)
  await poolUtil.removeVfs()
  const root = await navigator.storage.getDirectory()
  try {
    await root.removeEntry(OPFS_POOL_DIRECTORY, { recursive: true })
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

/** Worker only. Uses the opfs-sahpool VFS, which needs no SharedArrayBuffer. */
export async function openOpfsDatabase(): Promise<Database> {
  const sqlite3 = await loadSqlite()
  let poolUtil: Awaited<ReturnType<Sqlite3Static['installOpfsSAHPoolVfs']>>
  try {
    poolUtil = await sqlite3.installOpfsSAHPoolVfs(OPFS_POOL_OPTIONS)
  } catch (error) {
    if (isPoolBusyError(error)) throw new DatabaseBusyError(undefined, { cause: error })
    throw error
  }
  const open = () => new poolUtil.OpfsSAHPoolDb(OPFS_FILE)
  return wrap({
    open,
    exportBytes: () => poolUtil.exportFile(OPFS_FILE),
    replace(bytes, old) {
      old.close() // the pool file must be closed before it is overwritten
      // With a byte array the import is synchronous; the type says Promise.
      poolUtil.importDb(OPFS_FILE, bytes)
      return open()
    },
  })
}
