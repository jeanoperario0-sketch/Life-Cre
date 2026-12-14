/**
 * PIN-derived key wrapping and data encryption (WebCrypto only).
 *
 * The PIN derives a key-wrapping key with PBKDF2-HMAC-SHA-256. That key wraps a random AES-GCM 256 data key with
 * AES-GCM. The data key is extractable only inside `createKeyRing` and `rewrap`, long enough to wrap it; the copy
 * kept in a `KeyRing` is always non-extractable. Nothing here logs; PINs, keys and plaintext never leave memory.
 */

export interface KeyRing { dataKey: CryptoKey }

export interface WrappedKey { salt: Uint8Array; iterations: number; wrappedKey: Uint8Array; wrapIv: Uint8Array }

export const PBKDF2_ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12
const TAG_BYTES = 16
const DATA_KEY = { name: 'AES-GCM', length: 256 } as const

export function isValidPin(pin: string): boolean {
  return typeof pin === 'string' && /^[0-9]{6,12}$/.test(pin)
}

// A fresh same-realm copy: sqlite-wasm and jsdom hand out typed arrays WebCrypto may not accept as BufferSource.
const own = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes)
const random = (length: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(length))

// GCM authentication failure surfaces as an OperationError DOMException (possibly from another realm).
const isAuthFailure = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'OperationError'

function assertValidPin(pin: string): void {
  if (!isValidPin(pin)) throw new RangeError('The PIN must be 6 to 12 digits.')
}

async function deriveWrappingKey(pin: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: own(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

async function wrapUnderPin(dataKey: CryptoKey, pin: string, iterations: number): Promise<{ wrapped: WrappedKey; kek: CryptoKey }> {
  const salt = random(SALT_BYTES)
  const wrapIv = random(IV_BYTES)
  const kek = await deriveWrappingKey(pin, salt, iterations)
  const wrappedKey = new Uint8Array(await crypto.subtle.wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv: wrapIv }))
  return { wrapped: { salt, iterations, wrappedKey, wrapIv }, kek }
}

/** Unwraps with an already derived key. `null` when GCM authentication fails (wrong PIN). */
async function unwrapWith(kek: CryptoKey, w: WrappedKey, extractable: boolean): Promise<CryptoKey | null> {
  try {
    return await crypto.subtle.unwrapKey(
      'raw',
      own(w.wrappedKey),
      kek,
      { name: 'AES-GCM', iv: own(w.wrapIv) },
      DATA_KEY,
      extractable,
      ['encrypt', 'decrypt'],
    )
  } catch (error) {
    if (isAuthFailure(error)) return null
    throw error
  }
}

async function unwrapUnderPin(pin: string, w: WrappedKey, extractable: boolean): Promise<CryptoKey | null> {
  if (!isValidPin(pin)) return null
  return unwrapWith(await deriveWrappingKey(pin, w.salt, w.iterations), w, extractable)
}

/** `iterations` is for tests only; production always uses PBKDF2_ITERATIONS. */
export async function createKeyRing(
  pin: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<{ ring: KeyRing; wrapped: WrappedKey }> {
  assertValidPin(pin)
  const extractable = await crypto.subtle.generateKey(DATA_KEY, true, ['encrypt', 'decrypt'])
  const { wrapped, kek } = await wrapUnderPin(extractable, pin, iterations)
  // Keep only a non-extractable copy; it also proves the wrapped form opens.
  const dataKey = await unwrapWith(kek, wrapped, false)
  if (!dataKey) throw new Error('The new key could not be unwrapped.')
  return { ring: { dataKey }, wrapped }
}

/** `null` means the PIN is wrong. Uses the iteration count stored with the wrapped key. */
export async function unwrapKeyRing(pin: string, w: WrappedKey): Promise<KeyRing | null> {
  const dataKey = await unwrapUnderPin(pin, w, false)
  return dataKey ? { dataKey } : null
}

/**
 * Wraps the same data key under `newPin` with a new salt and IV. `null` means `oldPin` is wrong. Throws if `ring`
 * is not the key inside `w`, so a mismatched ring can never be rewrapped over the stored key.
 */
export async function rewrap(
  ring: KeyRing,
  oldPin: string,
  newPin: string,
  w: WrappedKey,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<WrappedKey | null> {
  assertValidPin(newPin)
  const extractable = await unwrapUnderPin(oldPin, w, true)
  if (!extractable) return null
  const probe = await encryptBytes(ring, random(16))
  await decryptBytes({ dataKey: extractable }, probe).catch(() => {
    throw new Error('The key ring does not match the wrapped key.')
  })
  return (await wrapUnderPin(extractable, newPin, iterations)).wrapped
}

/** Output: 12-byte IV followed by ciphertext and the 16-byte tag. A fresh random IV every call. */
export async function encryptBytes(ring: KeyRing, plain: Uint8Array): Promise<Uint8Array> {
  const iv = random(IV_BYTES)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ring.dataKey, own(plain)))
  const sealed = new Uint8Array(IV_BYTES + cipher.byteLength)
  sealed.set(iv, 0)
  sealed.set(cipher, IV_BYTES)
  return sealed
}

/** Throws if the data is truncated, tampered with, or sealed under another key. */
export async function decryptBytes(ring: KeyRing, sealed: Uint8Array): Promise<Uint8Array> {
  if (sealed.byteLength < IV_BYTES + TAG_BYTES) throw new RangeError('The encrypted data is too short.')
  const copy = own(sealed)
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: copy.subarray(0, IV_BYTES) },
    ring.dataKey,
    copy.subarray(IV_BYTES),
  )
  return new Uint8Array(plain)
}

export async function encryptText(ring: KeyRing, text: string): Promise<Uint8Array> {
  return encryptBytes(ring, new TextEncoder().encode(text))
}

export async function decryptText(ring: KeyRing, sealed: Uint8Array): Promise<string> {
  return new TextDecoder('utf-8', { fatal: true }).decode(await decryptBytes(ring, sealed))
}
