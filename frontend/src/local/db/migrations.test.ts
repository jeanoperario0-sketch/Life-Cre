import { describe, expect, it } from 'vitest'
import { openMemoryDatabase } from './database'
import { MIGRATIONS, memorySnapshots, migrate, schemaVersion, type Migration } from './migrations'

const fake: Migration[] = [
  { version: 1, name: 'one', sql: 'CREATE TABLE a (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO a (v) VALUES (\'kept\');' },
  { version: 2, name: 'two', sql: 'CREATE TABLE b (id INTEGER PRIMARY KEY);' },
]

describe('migrate', () => {
  it('runs pending migrations and sets user_version', async () => {
    const db = await openMemoryDatabase()
    const snapshots = memorySnapshots()
    const outcome = await migrate(db, snapshots, fake)
    expect(outcome).toEqual({ status: 'migrated', from: 0, to: 2 })
    expect(schemaVersion(db)).toBe(2)
    expect(db.get('SELECT count(*) AS n FROM b')).toEqual({ n: 0 })
    expect(await snapshots.load()).toBeNull()
  })

  it('does nothing when current', async () => {
    const db = await openMemoryDatabase()
    const snapshots = memorySnapshots()
    await migrate(db, snapshots, fake)
    expect(await migrate(db, snapshots, fake)).toEqual({ status: 'current', from: 2, to: 2 })
  })

  it('restores the copy when a migration throws', async () => {
    const db = await openMemoryDatabase()
    const snapshots = memorySnapshots()
    await migrate(db, snapshots, [fake[0]])
    const broken: Migration[] = [fake[0], { version: 2, name: 'bad', sql: 'CREATE TABLE c (id INTEGER); THIS IS NOT SQL;' }]
    const outcome = await migrate(db, snapshots, broken)
    expect(outcome.status).toBe('restored')
    if (outcome.status === 'restored') {
      expect(outcome.from).toBe(1)
      expect(outcome.error).not.toBe('')
    }
    expect(db.all('SELECT v FROM a')).toEqual([{ v: 'kept' }])
    expect(db.get('SELECT name FROM sqlite_master WHERE name = ?', ['c'])).toBeUndefined()
    expect(schemaVersion(db)).toBe(1)
    expect(await snapshots.load()).toBeNull()
  })

  it('restores a copy left by an interrupted run', async () => {
    const old = await openMemoryDatabase()
    old.exec('CREATE TABLE a (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO a (v) VALUES (\'before\'); PRAGMA user_version = 1;')
    const snapshots = memorySnapshots()
    await snapshots.save(old.exportBytes())

    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE half (id INTEGER)')
    const outcome = await migrate(db, snapshots, fake)
    expect(outcome.status).toBe('restored')
    expect(db.all('SELECT v FROM a')).toEqual([{ v: 'before' }])
    expect(schemaVersion(db)).toBe(1)
    expect(await snapshots.load()).toBeNull()
  })

  it('refuses data from a newer version of Life OS and leaves it untouched', async () => {
    const db = await openMemoryDatabase()
    const snapshots = memorySnapshots()
    await migrate(db, snapshots, fake)
    db.exec("INSERT INTO a (v) VALUES ('from the future'); PRAGMA user_version = 5;")
    const before = db.exportBytes()
    expect(await migrate(db, snapshots, fake)).toEqual({ status: 'newer', from: 5, known: 2 })
    expect(schemaVersion(db)).toBe(5)
    expect(db.exportBytes()).toEqual(before)
    expect(await snapshots.load()).toBeNull()
  })

  it("leaves a newer version's unfinished-update copy in place and never opens newer data", async () => {
    const newer = await openMemoryDatabase()
    newer.exec("CREATE TABLE a (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO a (v) VALUES ('newer, before its update'); PRAGMA user_version = 5;")
    const snapshots = memorySnapshots()
    const copy = newer.exportBytes()
    await snapshots.save(copy)
    // The newer app stopped part-way through its own migration to 6.
    const db = await openMemoryDatabase()
    db.exec('CREATE TABLE half (id INTEGER); PRAGMA user_version = 6;')
    const before = db.exportBytes()
    expect(await migrate(db, snapshots, fake)).toEqual({ status: 'newer', from: 5, known: 2 })
    expect(db.exportBytes()).toEqual(before)
    expect(await snapshots.load()).toEqual(copy)
  })

  it('foundation migration creates profile, lock and app_settings', async () => {
    const db = await openMemoryDatabase()
    const outcome = await migrate(db, memorySnapshots())
    expect(outcome.status).toBe('migrated')
    const names = db
      .all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('profile','lock','app_settings') ORDER BY name")
      .map((r) => r.name)
    expect(names).toEqual(['app_settings', 'lock', 'profile'])
    expect(MIGRATIONS[0]).toMatchObject({ version: 1, name: 'foundation' })
    expect(() => db.exec("INSERT INTO profile (id, display_name, time_zone, locale, currency, week_start, units, show_streaks, visible_modules, version) VALUES ('x','a','UTC','en','USD',1,'metric',1,'[]',1)")).toThrow()
  })
})
