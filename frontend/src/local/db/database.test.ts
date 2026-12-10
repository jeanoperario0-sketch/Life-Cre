import { describe, expect, it } from 'vitest'
import { openMemoryDatabase } from './database'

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
})
