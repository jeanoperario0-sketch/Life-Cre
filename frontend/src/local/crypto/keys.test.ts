import { describe, expect, it } from 'vitest'
import {
  PBKDF2_ITERATIONS,
  createKeyRing,
  decryptBytes,
  decryptText,
  encryptBytes,
  encryptText,
  isValidPin,
  rewrap,
  unwrapKeyRing,
} from './keys'

// Tests use a small iteration count; production uses PBKDF2_ITERATIONS.
const FAST = 1_000
const PIN = '123456'
const bytes = (value: Uint8Array) => Array.from(value)

describe('keys', () => {
  it('uses 600,000 PBKDF2 iterations by default', () => {
    expect(PBKDF2_ITERATIONS).toBe(600_000)
  })

  it('records the wrapping parameters: 16-byte salt, 12-byte IV, the iterations used', async () => {
    const { wrapped } = await createKeyRing(PIN, FAST)
    expect(wrapped.salt.byteLength).toBe(16)
    expect(wrapped.wrapIv.byteLength).toBe(12)
    expect(wrapped.iterations).toBe(FAST)
    // A raw 256-bit key wrapped with AES-GCM: 32 bytes of key plus a 16-byte tag.
    expect(wrapped.wrappedKey.byteLength).toBe(48)
  })

  it('round-trips text and bytes', async () => {
    const { ring } = await createKeyRing(PIN, FAST)
    const text = 'Dear journal: café, 日本, 🙂'
    expect(await decryptText(ring, await encryptText(ring, text))).toBe(text)
    const plain = new Uint8Array([0, 1, 2, 250, 255])
    expect(bytes(await decryptBytes(ring, await encryptBytes(ring, plain)))).toEqual(bytes(plain))
    expect(bytes(await decryptBytes(ring, await encryptBytes(ring, new Uint8Array())))).toEqual([])
  })

  it('lays out sealed data as a 12-byte IV followed by ciphertext and tag', async () => {
    const { ring } = await createKeyRing(PIN, FAST)
    const sealed = await encryptBytes(ring, new Uint8Array(10))
    expect(sealed.byteLength).toBe(12 + 10 + 16)
  })

  it('uses a fresh IV for every encryption', async () => {
    const { ring } = await createKeyRing(PIN, FAST)
    const a = await encryptText(ring, 'same text')
    const b = await encryptText(ring, 'same text')
    expect(bytes(a)).not.toEqual(bytes(b))
    expect(bytes(a.subarray(0, 12))).not.toEqual(bytes(b.subarray(0, 12)))
  })

  it('unwraps with the right PIN and decrypts what the created ring wrote', async () => {
    const { ring, wrapped } = await createKeyRing(PIN, FAST)
    const sealed = await encryptText(ring, 'hello')
    const unwrapped = await unwrapKeyRing(PIN, wrapped)
    expect(unwrapped).not.toBeNull()
    expect(await decryptText(unwrapped!, sealed)).toBe('hello')
  })

  it('returns null for a wrong PIN', async () => {
    const { wrapped } = await createKeyRing(PIN, FAST)
    expect(await unwrapKeyRing('654321', wrapped)).toBeNull()
    expect(await unwrapKeyRing('', wrapped)).toBeNull()
  })

  it('keeps the data key non-extractable in memory', async () => {
    const { ring, wrapped } = await createKeyRing(PIN, FAST)
    expect(ring.dataKey.extractable).toBe(false)
    expect([...ring.dataKey.usages].sort()).toEqual(['decrypt', 'encrypt'])
    const unwrapped = await unwrapKeyRing(PIN, wrapped)
    expect(unwrapped!.dataKey.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', unwrapped!.dataKey)).rejects.toThrow()
  })

  it('rewraps under a new PIN with a new salt and IV; earlier data stays readable', async () => {
    const { ring, wrapped } = await createKeyRing(PIN, FAST)
    const sealed = await encryptText(ring, 'written before the change')
    const next = await rewrap(ring, PIN, '98765432', wrapped, FAST)
    expect(next).not.toBeNull()
    expect(bytes(next!.salt)).not.toEqual(bytes(wrapped.salt))
    expect(bytes(next!.wrapIv)).not.toEqual(bytes(wrapped.wrapIv))
    expect(await unwrapKeyRing(PIN, next!)).toBeNull()
    const ring2 = await unwrapKeyRing('98765432', next!)
    expect(ring2).not.toBeNull()
    expect(await decryptText(ring2!, sealed)).toBe('written before the change')
  })

  it('rewrap returns null when the current PIN is wrong', async () => {
    const { ring, wrapped } = await createKeyRing(PIN, FAST)
    expect(await rewrap(ring, '000000', '98765432', wrapped, FAST)).toBeNull()
  })

  it('rewrap refuses a ring that does not belong to the wrapped key', async () => {
    const first = await createKeyRing(PIN, FAST)
    const other = await createKeyRing(PIN, FAST)
    await expect(rewrap(other.ring, PIN, '98765432', first.wrapped, FAST)).rejects.toThrow()
  })

  it('refuses to create or rewrap with an invalid PIN', async () => {
    await expect(createKeyRing('12345', FAST)).rejects.toThrow()
    const { ring, wrapped } = await createKeyRing(PIN, FAST)
    await expect(rewrap(ring, PIN, 'abcdef', wrapped, FAST)).rejects.toThrow()
  })

  it('fails to decrypt tampered or truncated data', async () => {
    const { ring } = await createKeyRing(PIN, FAST)
    const sealed = await encryptText(ring, 'hello')
    const tampered = sealed.slice()
    tampered[tampered.length - 1] ^= 1
    await expect(decryptText(ring, tampered)).rejects.toThrow()
    await expect(decryptBytes(ring, sealed.subarray(0, 20))).rejects.toThrow()
  })

  it('isValidPin accepts 6 to 12 digits only', () => {
    expect(isValidPin('123456')).toBe(true)
    expect(isValidPin('123456789012')).toBe(true)
    expect(isValidPin('12345')).toBe(false)
    expect(isValidPin('1234567890123')).toBe(false)
    expect(isValidPin('12a456')).toBe(false)
    expect(isValidPin('123456\n')).toBe(false)
    expect(isValidPin('١٢٣٤٥٦')).toBe(false) // non-ASCII digits
  })
})
