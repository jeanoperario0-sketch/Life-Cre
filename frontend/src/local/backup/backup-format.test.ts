import { describe, expect, it } from 'vitest'
import { createKeyRing } from '../crypto/keys'
import { BACKUP_MAGIC, BackupFormatError, decodeBackup, encodeBackup, readHeader, type BackupHeader } from './backup-format'

const header = (over: Partial<BackupHeader> = {}): BackupHeader => ({
  format: 1,
  schema_version: 1,
  created_at: '2026-12-10T08:00:00.000Z',
  app_version: '0.0.0',
  kdf: { salt: 'AAAAAAAAAAAAAAAAAAAAAA==', iterations: 1_000 },
  wrapped_key: 'AAAA',
  wrap_iv: 'AAAAAAAAAAAAAAAA',
  ...over,
})

const bytes = (...values: number[]) => new Uint8Array(values)
const codeOf = (fn: () => unknown) => {
  try {
    fn()
  } catch (error) {
    return error instanceof BackupFormatError ? error.code : `not a BackupFormatError: ${String(error)}`
  }
  return 'no error'
}
const asyncCodeOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'no error',
    (error: unknown) => (error instanceof BackupFormatError ? error.code : `not a BackupFormatError: ${String(error)}`),
  )

describe('backup format', () => {
  it('round-trips the header and two entries', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const db = crypto.getRandomValues(new Uint8Array(5_000))
    const file = await encodeBackup(header(), ring, [
      { name: 'database.sqlite3', bytes: db },
      { name: 'files/photo é.jpg', bytes: bytes(1, 2, 3) },
    ])
    expect(new TextDecoder().decode(file.subarray(0, BACKUP_MAGIC.length + 1))).toBe(`${BACKUP_MAGIC}\n`)
    expect(readHeader(file)).toEqual(header())
    const entries = await decodeBackup(file, ring)
    expect(entries.map((e) => e.name)).toEqual(['database.sqlite3', 'files/photo é.jpg'])
    expect(entries[0]!.bytes).toEqual(db)
    expect(entries[1]!.bytes).toEqual(bytes(1, 2, 3))
  })

  it('round-trips an empty entry', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const file = await encodeBackup(header(), ring, [{ name: 'database.sqlite3', bytes: new Uint8Array(0) }])
    expect((await decodeBackup(file, ring))[0]!.bytes.byteLength).toBe(0)
  })

  it('refuses random bytes as not_backup', () => {
    expect(codeOf(() => readHeader(crypto.getRandomValues(new Uint8Array(4_096))))).toBe('not_backup')
    expect(codeOf(() => readHeader(new Uint8Array(0)))).toBe('not_backup')
  })

  it('refuses a header that is not valid JSON or has the wrong shape as not_backup', () => {
    const enc = new TextEncoder()
    expect(codeOf(() => readHeader(enc.encode(`${BACKUP_MAGIC}\n{nope\nxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)))).toBe('not_backup')
    const wrongFormat = JSON.stringify({ ...header(), format: 2 })
    expect(codeOf(() => readHeader(enc.encode(`${BACKUP_MAGIC}\n${wrongFormat}\nxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)))).toBe('not_backup')
  })

  it('reports a file cut in half as truncated or damaged', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const file = await encodeBackup(header(), ring, [{ name: 'database.sqlite3', bytes: crypto.getRandomValues(new Uint8Array(2_000)) }])
    const half = file.slice(0, Math.floor(file.byteLength / 2))
    let code: string
    try {
      readHeader(half)
      code = await asyncCodeOf(decodeBackup(half, ring))
    } catch (error) {
      code = error instanceof BackupFormatError ? error.code : String(error)
    }
    expect(['truncated', 'damaged']).toContain(code)
  })

  it('reports a file cut inside the header as truncated', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const file = await encodeBackup(header(), ring, [{ name: 'database.sqlite3', bytes: bytes(1) }])
    expect(codeOf(() => readHeader(file.slice(0, BACKUP_MAGIC.length + 20)))).toBe('truncated')
  })

  it('reports a flipped ciphertext byte as damaged', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const file = await encodeBackup(header(), ring, [{ name: 'database.sqlite3', bytes: crypto.getRandomValues(new Uint8Array(500)) }])
    const flipped = file.slice()
    flipped[flipped.byteLength - 40]! ^= 0x01
    expect(await asyncCodeOf(decodeBackup(flipped, ring))).toBe('damaged')
  })

  it('reports a file sealed under another key as damaged', async () => {
    const { ring } = await createKeyRing('123456', 1_000)
    const other = await createKeyRing('123456', 1_000)
    const file = await encodeBackup(header(), ring, [{ name: 'database.sqlite3', bytes: bytes(1, 2) }])
    expect(await asyncCodeOf(decodeBackup(file, other.ring))).toBe('damaged')
  })
})
