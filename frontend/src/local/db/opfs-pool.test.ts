import { afterEach, describe, expect, it, vi } from 'vitest'
import { installFakeOpfs, type FakeOpfs } from '@/test/fake-opfs'
import { openOpfsDatabase, wipeOpfs, type Database } from './database'
import { opfsImportCopy, opfsSnapshots } from './migrations'

// The real opfs-sahpool VFS (the browser build of sqlite-wasm), on an in-memory OPFS.
vi.mock('@sqlite.org/sqlite-wasm', () => import('@/test/sqlite-wasm-browser'))

let fs: FakeOpfs | null = null
let db: Database | null = null

afterEach(async () => {
  try {
    db?.close()
  } catch {
    // already closed
  }
  db = null
  // Releases the pool so the next test installs it afresh on its own fake OPFS.
  await wipeOpfs()
  fs?.restore()
  fs = null
})

/** A file another app on the same origin keeps in the OPFS root, and one of its directories. */
async function foreignEntries(opfs: FakeOpfs) {
  const other = await opfs.root.getFileHandle('neja-app.sqlite3', { create: true })
  const writable = await other.createWritable()
  await writable.write(new Uint8Array([1, 2, 3]))
  await writable.close()
  await (await opfs.root.getDirectoryHandle('.neja', { create: true })).getFileHandle('cache.bin', { create: true })
}

describe('OPFS layout: one directory, life-os/ (the origin may be shared with other apps)', () => {
  it('keeps the database and both copies inside life-os/, nothing in the origin root', async () => {
    fs = installFakeOpfs()
    db = await openOpfsDatabase()
    db.exec('CREATE TABLE t (note TEXT)')
    db.exec("INSERT INTO t VALUES ('kept')")
    await opfsSnapshots().save(db.exportBytes())
    await opfsImportCopy().save(db.exportBytes())

    const paths = fs.root.paths()
    expect(paths.length).toBeGreaterThan(2)
    expect(paths.filter((p) => !p.startsWith('life-os/'))).toEqual([])
    expect(paths).toContain('life-os/pre-migration.sqlite3')
    expect(paths).toContain('life-os/pre-import.sqlite3')
    expect(new Uint8Array(await opfsImportCopy().load() ?? [])).toEqual(db.exportBytes())
  })

  it('reads a missing copy as absent and clears it without error, before life-os/ exists', async () => {
    fs = installFakeOpfs()
    expect(await opfsSnapshots().load()).toBeNull()
    await opfsImportCopy().clear()
    expect(fs.root.paths()).toEqual([])
  })

  it('erase removes life-os/ only: another app\'s files in the same origin survive', async () => {
    fs = installFakeOpfs()
    await foreignEntries(fs)
    db = await openOpfsDatabase()
    db.exec('CREATE TABLE t (note TEXT)')
    await opfsSnapshots().save(db.exportBytes())
    await opfsImportCopy().save(db.exportBytes())
    db.close()
    db = null

    await wipeOpfs()
    expect(fs.root.paths()).toEqual(['.neja/', '.neja/cache.bin', 'neja-app.sqlite3'])
  })

  it('erase with nothing stored leaves the origin as it was', async () => {
    fs = installFakeOpfs()
    await foreignEntries(fs)
    await wipeOpfs()
    expect(fs.root.paths()).toEqual(['.neja/', '.neja/cache.bin', 'neja-app.sqlite3'])
  })
})
