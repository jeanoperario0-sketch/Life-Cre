import { describe, expect, it } from 'vitest'
import { isPoolBusyError, OPFS_APP_DIRECTORY, OPFS_POOL_OPTIONS, openMemoryDatabase, removeAllEntries, removeAppDirectory } from './database'

describe('memory database', () => {
  it('stores and reads rows', async () => {
    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)')
    db.exec('INSERT INTO t (name) VALUES (?), (?)', ['a', 'b'])
    expect(db.all('SELECT id, name FROM t ORDER BY id')).toEqual([
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ])
    expect(db.get('SELECT name FROM t WHERE id = ?', [2])).toEqual({ name: 'b' })
    expect(db.get('SELECT name FROM t WHERE id = ?', [9])).toBeUndefined()
    db.close()
  })

  it('transaction rolls back on throw', async () => {
    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)')
    expect(() =>
      db.transaction(() => {
        db.exec('INSERT INTO t DEFAULT VALUES')
        throw new Error('boom')
      }),
    ).toThrow('boom')
    expect(db.get<{ n: number }>('SELECT count(*) AS n FROM t')?.n).toBe(0)
    db.close()
  })

  it('exports and imports the whole file', async () => {
    const a = await openMemoryDatabase()
    a.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)')
    a.exec('INSERT INTO t (name) VALUES (?)', ['kept'])
    const bytes = a.exportBytes()
    a.close()
    const b = await openMemoryDatabase()
    b.importBytes(bytes)
    expect(b.all('SELECT name FROM t')).toEqual([{ name: 'kept' }])
    b.close()
  })

  it('keeps money exact', async () => {
    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE m (v INTEGER)')
    db.exec('INSERT INTO m (v) VALUES (?), (?)', [9007199254740993n, 250])
    expect(db.all<{ v: unknown }>('SELECT v FROM m ORDER BY rowid').map((r) => r.v)).toEqual([
      9007199254740993n,
      250,
    ])
    db.close()
  })

  it('import replaces a non-empty database', async () => {
    const a = await openMemoryDatabase()
    a.exec('CREATE TABLE t (name TEXT)')
    a.exec('INSERT INTO t VALUES (?)', ['new'])
    const bytes = a.exportBytes()
    const b = await openMemoryDatabase()
    b.exec('CREATE TABLE old (x INTEGER)')
    b.exec('CREATE TABLE t (name TEXT)')
    b.exec('INSERT INTO t VALUES (?)', ['stale'])
    b.importBytes(bytes)
    expect(b.all('SELECT name FROM t')).toEqual([{ name: 'new' }])
    expect(b.all("SELECT name FROM sqlite_master WHERE name = 'old'")).toEqual([])
    a.close()
    b.close()
  })

  it('a failed import leaves the original data readable', async () => {
    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE t (name TEXT)')
    db.exec('INSERT INTO t VALUES (?)', ['kept'])
    expect(() => db.importBytes(new Uint8Array([1, 2, 3]))).toThrow()
    expect(db.all('SELECT name FROM t')).toEqual([{ name: 'kept' }])
    db.exec('INSERT INTO t VALUES (?)', ['still writable'])
    db.close()
  })
})

describe('isPoolBusyError', () => {
  const named = (name: string, message = 'x') => Object.assign(new Error(message), { name })
  it('is true when the access handles are held elsewhere', () => {
    expect(isPoolBusyError(named('NoModificationAllowedError'))).toBe(true)
    expect(isPoolBusyError(new Error('Failed to execute createSyncAccessHandle'))).toBe(true)
    expect(isPoolBusyError(new Error('Could not acquire access handle'))).toBe(true)
  })
  it('is false for every other failure', () => {
    expect(isPoolBusyError(named('NotSupportedError'))).toBe(false)
    expect(isPoolBusyError(named('SecurityError'))).toBe(false)
    expect(isPoolBusyError(named('QuotaExceededError'))).toBe(false)
    expect(isPoolBusyError(new Error('boom'))).toBe(false)
    expect(isPoolBusyError('NoModificationAllowedError')).toBe(false)
  })
})

describe('OPFS pool options', () => {
  // A second tab is an expected state, not an error: the pool must not print its busy failure to the console
  // (seen in the real browser, e2e-offline "second tab"). Errors still reach the host as exceptions.
  it('turns off the pool\'s own console logging', () => {
    expect(OPFS_POOL_OPTIONS.verbosity).toBe(0)
  })
  it('keeps the member\'s data when the pool fails to start', () => {
    expect(OPFS_POOL_OPTIONS.preserveOnInitFailure).toBe(true)
  })
})

/** A stand-in for the OPFS root: names to (nested) entries. */
function fakeDirectory(names: string[], { stuck = [] as string[] } = {}) {
  const entries = new Set(names)
  return {
    entries,
    async *keys() {
      for (const name of [...entries]) yield name
    },
    async removeEntry(name: string, options?: { recursive?: boolean }) {
      if (!options?.recursive) throw new Error('must be recursive')
      if (stuck.includes(name)) throw new DOMException('The file is in use.', 'NoModificationAllowedError')
      if (!entries.delete(name)) throw new DOMException('Gone.', 'NotFoundError')
    },
  }
}

describe('removeAllEntries (erase)', () => {
  it('removes every entry of the Life OS directory: the pool, both copies and anything else', async () => {
    const dir = fakeDirectory(['database', 'pre-migration.sqlite3', 'pre-import.sqlite3', 'files'])
    await removeAllEntries(dir)
    expect([...dir.entries]).toEqual([])
  })

  it('throws when an entry cannot be removed, after trying the others', async () => {
    const dir = fakeDirectory(['database', 'pre-import.sqlite3'], { stuck: ['database'] })
    await expect(removeAllEntries(dir)).rejects.toThrow()
    expect([...dir.entries]).toEqual(['database'])
  })
})

/** An OPFS root holding the Life OS directory (with `inside`) next to another app's entries. */
function fakeRoot(inside: string[] | null, options: { stuck?: string[] } = {}) {
  const app = inside ? fakeDirectory(inside, options) : null
  const root = fakeDirectory(['neja-app.sqlite3', '.neja', ...(app ? [OPFS_APP_DIRECTORY] : [])])
  return {
    root,
    app,
    handle: {
      keys: root.keys,
      removeEntry: root.removeEntry,
      async getDirectoryHandle(name: string) {
        if (name === OPFS_APP_DIRECTORY && app && root.entries.has(name)) return app
        throw new DOMException('Gone.', 'NotFoundError')
      },
    },
  }
}

describe('removeAppDirectory (erase scope: the origin may be shared with other apps)', () => {
  it('lives in one directory, life-os/', () => {
    expect(OPFS_APP_DIRECTORY).toBe('life-os')
    expect(OPFS_POOL_OPTIONS.directory).toBe('life-os/database')
  })

  it('removes the Life OS directory and leaves every other entry of the origin root', async () => {
    const { root, handle } = fakeRoot(['database', 'pre-import.sqlite3'])
    await removeAppDirectory(handle)
    expect([...root.entries]).toEqual(['neja-app.sqlite3', '.neja'])
  })

  it('does nothing when there is no Life OS directory', async () => {
    const { root, handle } = fakeRoot(null)
    await removeAppDirectory(handle)
    expect([...root.entries]).toEqual(['neja-app.sqlite3', '.neja'])
  })

  it('throws and keeps the directory when an entry inside cannot be removed; other apps untouched', async () => {
    const { root, app, handle } = fakeRoot(['database', 'pre-import.sqlite3'], { stuck: ['database'] })
    await expect(removeAppDirectory(handle)).rejects.toThrow()
    expect([...app!.entries]).toEqual(['database'])
    expect([...root.entries]).toEqual(['neja-app.sqlite3', '.neja', OPFS_APP_DIRECTORY])
  })
})
