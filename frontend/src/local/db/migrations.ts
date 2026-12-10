import { OPFS_APP_DIRECTORY, type Database } from './database'

export interface Migration {
  version: number
  name: string
  sql: string
}

export interface Snapshots {
  save(bytes: Uint8Array): Promise<void>
  load(): Promise<Uint8Array | null>
  clear(): Promise<void>
}

export type MigrationOutcome =
  | { status: 'current' | 'migrated'; from: number; to: number }
  | { status: 'restored'; from: number; error: string }
  /** The data was written by a newer Life OS (`from` above the newest migration this copy knows). Nothing is touched. */
  | { status: 'newer'; from: number; known: number }

function loadMigrations(files: Record<string, string>): Migration[] {
  const list = Object.entries(files)
    .map(([path, sql]) => {
      const match = /\/(\d{4})_([^/]+)\.sql$/.exec(path)
      if (!match) throw new Error(`Migration file name must look like 0001_name.sql: ${path}`)
      return { version: Number(match[1]), name: match[2], sql }
    })
    .sort((a, b) => a.version - b.version)
  list.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(`Migration versions must be unique and without gaps; found ${migration.version} at position ${index + 1}.`)
    }
  })
  return list
}

export const MIGRATIONS: Migration[] = loadMigrations(
  import.meta.glob('./migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
)

const SQLITE_MAGIC = 'SQLite format 3\0'
/** The smallest SQLite file: one page of the minimum page size. */
const MIN_SQLITE_BYTES = 512

/** True when `bytes` starts like an SQLite database file and is at least one page long. */
export function isSqliteFile(bytes: Uint8Array): boolean {
  if (bytes.byteLength < MIN_SQLITE_BYTES) return false
  for (let i = 0; i < SQLITE_MAGIC.length; i++) if (bytes[i] !== SQLITE_MAGIC.charCodeAt(i)) return false
  return true
}

/**
 * Loads a kept copy (pre-migration or pre-import). A copy that is not a database (a save that never finished
 * leaves an empty or partial file) is treated as absent and cleared best-effort. That is safe: the live database is
 * only replaced after a save has resolved, so an unfinished copy never stands in for data that is gone.
 */
export async function loadValidCopy(copy: Snapshots): Promise<Uint8Array | null> {
  const bytes = await copy.load()
  if (!bytes) return null
  if (isSqliteFile(bytes)) return bytes
  try {
    await copy.clear()
  } catch {
    // Ignored again on the next load.
  }
  return null
}

/** The user_version stored in an SQLite file's header (bytes 60-63, big-endian), without opening it. */
export function copyVersion(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(60)
}

export function schemaVersion(db: Database): number {
  return Number(db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0)
}

export function memorySnapshots(): Snapshots {
  let copy: Uint8Array | null = null
  return {
    async save(bytes) {
      copy = bytes.slice()
    },
    async load() {
      return copy
    },
    async clear() {
      copy = null
    },
  }
}

const SNAPSHOT_FILE = 'pre-migration.sqlite3'
/** The member's data from just before a backup import replaced it; see backup-service. */
export const PRE_IMPORT_FILE = 'pre-import.sqlite3'

const isNotFound = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError'

/**
 * Worker only: keeps one copy as a plain file in the Life OS directory of the origin's OPFS (never its root, which
 * other apps on the same origin may use). Saving creates the directory; loading or clearing without it finds nothing.
 */
export function opfsFileCopy(fileName: string): Snapshots {
  const dir = async (create: boolean) => (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_APP_DIRECTORY, { create })
  return {
    async save(bytes) {
      const handle = await (await dir(true)).getFileHandle(fileName, { create: true })
      const writable = await handle.createWritable()
      await writable.write(bytes as BufferSource)
      await writable.close()
    },
    async load() {
      try {
        const handle = await (await dir(false)).getFileHandle(fileName)
        return new Uint8Array(await (await handle.getFile()).arrayBuffer())
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },
    async clear() {
      try {
        await (await dir(false)).removeEntry(fileName)
      } catch (error) {
        if (!isNotFound(error)) throw error
      }
    },
  }
}

/** Worker only: the pre-migration copy. */
export function opfsSnapshots(): Snapshots {
  return opfsFileCopy(SNAPSHOT_FILE)
}

/** Worker only: the pre-import copy. */
export function opfsImportCopy(): Snapshots {
  return opfsFileCopy(PRE_IMPORT_FILE)
}

export async function migrate(
  db: Database,
  snapshots: Snapshots,
  migrations: Migration[] = MIGRATIONS,
): Promise<MigrationOutcome> {
  const known = migrations.reduce((max, m) => Math.max(max, m.version), 0)
  const left = await loadValidCopy(snapshots)
  // A copy left by a newer Life OS whose update stopped part-way: only that newer version may restore it. Keep it,
  // and do not open the data here.
  if (left && copyVersion(left) > known) return { status: 'newer', from: copyVersion(left), known }
  if (left) {
    // A previous run stopped part-way through a migration: go back to the state before it.
    db.importBytes(left)
    await snapshots.clear()
    return { status: 'restored', from: schemaVersion(db), error: 'The previous update did not finish.' }
  }

  const from = schemaVersion(db)
  if (from > known) return { status: 'newer', from, known }
  const pending = migrations.filter((m) => m.version > from).sort((a, b) => a.version - b.version)
  if (pending.length === 0) return { status: 'current', from, to: from }

  const saved = db.exportBytes()
  await snapshots.save(saved)
  try {
    db.transaction(() => {
      for (const migration of pending) db.exec(migration.sql)
      db.exec(`PRAGMA user_version = ${pending[pending.length - 1].version}`)
    })
  } catch (error) {
    db.importBytes(saved)
    await snapshots.clear()
    return { status: 'restored', from, error: error instanceof Error ? error.message : String(error) }
  }
  await snapshots.clear()
  return { status: 'migrated', from, to: pending[pending.length - 1].version }
}
