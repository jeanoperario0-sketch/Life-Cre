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
  /**
   * The storage error behind the last failed statement, if the backend can see one the SQL error hides (see
   * recordQuotaErrors). Cleared before every statement.
   */
  storageError?: { take(): unknown; clear(): void }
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
  /** Runs one statement; a storage error the backend saw while it ran becomes the SQL error's `cause`. */
  const run = <T>(statement: () => T): T => {
    backend.storageError?.clear()
    try {
      return statement()
    } catch (error) {
      const cause = backend.storageError?.take()
      if (cause && error instanceof Error && error.cause === undefined) {
        Object.defineProperty(error, 'cause', { value: cause, configurable: true, writable: true })
      }
      throw error
    }
  }
  const self: Database = {
    exec(sql, params) {
      run(() => db.exec({ sql, bind: bind(params) }))
    },
    all<T>(sql: string, params?: SqlValue[]): T[] {
      const rows = run(() => db.exec({ sql, bind: bind(params), rowMode: 'object', returnValue: 'resultRows' })) as unknown as T[]
      return rows.map(normalise)
    },
    get<T>(sql: string, params?: SqlValue[]): T | undefined {
      return self.all<T>(sql, params)[0]
    },
    transaction<T>(fn: () => T): T {
      run(() => db.exec('BEGIN IMMEDIATE'))
      try {
        const result = fn()
        run(() => db.exec('COMMIT'))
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
 * Every file Life OS keeps in the origin's OPFS lives under this one directory: the database pool, the
 * pre-migration and pre-import copies. The origin is not Life OS's alone (a github.io site serves every app its
 * owner publishes there), so Life OS never writes, reads or erases anything outside it. The one exception is not
 * ours: opfs-sahpool briefly creates and removes a `.opfs-sahpool-sync-check-*` probe file in the root at start.
 */
export const OPFS_APP_DIRECTORY = 'life-os'

/**
 * `directory`: the pool's files, inside the Life OS directory. `preserveOnInitFailure`: without it sqlite-wasm
 * deletes the whole pool directory (the member's database) when init fails for any reason.
 * `forceReinitIfPreviouslyFailed`: lets a later attempt in the same worker try again. `verbosity: 0`: the pool never
 * writes to the console. Its errors still reach the host as exceptions, which shows them as states ("open in another
 * tab", "didn't open"); logged, a second tab printed a console error every start.
 */
export const OPFS_POOL_OPTIONS = {
  name: 'lifeos',
  directory: `${OPFS_APP_DIRECTORY}/database`,
  preserveOnInitFailure: true,
  forceReinitIfPreviouslyFailed: true,
  verbosity: 0,
} as const

const isNotFound = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'NotFoundError'

/** The part of FileSystemDirectoryHandle erase uses. */
export interface DirectoryLike {
  keys(): AsyncIterable<string>
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>
}

/** The part of the OPFS root erase uses. */
export interface RootLike extends DirectoryLike {
  getDirectoryHandle(name: string): Promise<DirectoryLike>
}

/**
 * Removes every entry of `dir`, recursively. Tries them all, then throws if any could not be removed. An entry
 * already gone counts as removed.
 */
export async function removeAllEntries(dir: DirectoryLike): Promise<void> {
  const names: string[] = []
  for await (const name of dir.keys()) names.push(name)
  let failure: unknown = null
  for (const name of names) {
    try {
      await dir.removeEntry(name, { recursive: true })
    } catch (error) {
      if (!isNotFound(error)) failure ??= error
    }
  }
  if (failure) throw failure
}

/**
 * Removes the Life OS directory and everything in it; nothing else in `root`, which other apps on the same origin
 * may use. Tries every entry inside, then throws if any is left. No directory counts as removed.
 */
export async function removeAppDirectory(root: RootLike): Promise<void> {
  let dir: DirectoryLike
  try {
    dir = await root.getDirectoryHandle(OPFS_APP_DIRECTORY)
  } catch (error) {
    if (isNotFound(error)) return
    throw error
  }
  await removeAllEntries(dir)
  try {
    await root.removeEntry(OPFS_APP_DIRECTORY, { recursive: true })
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

/**
 * Worker only. Deletes everything Life OS keeps in this origin's OPFS, which is the Life OS directory only: the
 * pool with every database file, the pre-migration and pre-import copies. Other apps' entries in the origin root are
 * left alone. Every handle on the pool must be closed first. Afterwards this worker can no longer open the pool:
 * start a fresh worker. Throws if anything is left, since `removeVfs` itself only logs a failed removal.
 */
export async function wipeOpfs(): Promise<void> {
  try {
    const sqlite3 = await loadSqlite()
    const poolUtil = await sqlite3.installOpfsSAHPoolVfs(OPFS_POOL_OPTIONS)
    // Releases the pool's access handles so its files can be removed.
    await poolUtil.removeVfs()
  } catch {
    // The pool may never have opened (a database that failed to start); the files are removed below either way.
  }
  const root = (await navigator.storage.getDirectory()) as unknown as RootLike
  await removeAppDirectory(root)
}

const isQuotaError = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'QuotaExceededError'

/** The last QuotaExceededError a sync access handle threw in this worker, until the next statement starts. */
let lastQuotaError: unknown = null
const RECORDING = Symbol.for('lifeos.record-quota-errors')

/**
 * opfs-sahpool catches the QuotaExceededError a full device throws from a file write, returns a plain SQLITE_IOERR
 * to SQLite and keeps the original to itself, so the SQL error alone cannot tell "out of space" from any other disk
 * error. This wraps the sync access handle's write, truncate and flush (in this worker's global only, once) to note
 * such an error, then rethrows it unchanged. The database wrapper attaches it as the failed statement's `cause`,
 * which isStorageFullError reads. Nothing is logged.
 */
function recordQuotaErrors(): void {
  const handle = (globalThis as unknown as { FileSystemSyncAccessHandle?: { prototype: Record<PropertyKey, unknown> } }).FileSystemSyncAccessHandle
  const proto = handle?.prototype
  if (!proto || proto[RECORDING]) return
  for (const method of ['write', 'truncate', 'flush']) {
    const original = proto[method]
    if (typeof original !== 'function') continue
    proto[method] = function (this: unknown, ...args: unknown[]) {
      try {
        return (original as (...a: unknown[]) => unknown).apply(this, args)
      } catch (error) {
        if (isQuotaError(error)) lastQuotaError = error
        throw error
      }
    }
  }
  proto[RECORDING] = true
}

const quotaErrors = {
  take(): unknown {
    const error = lastQuotaError
    lastQuotaError = null
    return error
  },
  clear(): void {
    lastQuotaError = null
  },
}

/** Worker only. Uses the opfs-sahpool VFS, which needs no SharedArrayBuffer. */
export async function openOpfsDatabase(): Promise<Database> {
  recordQuotaErrors()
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
    storageError: quotaErrors,
    exportBytes: () => poolUtil.exportFile(OPFS_FILE),
    replace(bytes, old) {
      old.close() // the pool file must be closed before it is overwritten
      // With a byte array the import is synchronous; the type says Promise.
      poolUtil.importDb(OPFS_FILE, bytes)
      return open()
    },
  })
}
