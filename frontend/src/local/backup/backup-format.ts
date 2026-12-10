/**
 * The Life OS backup file. Layout:
 *
 *   BACKUP_MAGIC, '\n', header JSON (UTF-8, one line), '\n', encryptBytes(ring, container)
 *
 * `container` holds the entries one after another as `[u32 nameLength][name UTF-8][u64 size][bytes]`, little-endian.
 * 'database.sqlite3' comes first, then any 'files/...'. The header is plain text: it carries what is needed to unwrap
 * the data key with the PIN (salt, iterations, wrapped key), never a key or member data.
 */
import { decryptBytes, encryptBytes, type KeyRing } from '../crypto/keys'

export const BACKUP_MAGIC = 'LIFEOS-BACKUP'

export interface BackupHeader {
  format: 1
  schema_version: number
  created_at: string
  app_version: string
  kdf: { salt: string /* base64 */; iterations: number }
  wrapped_key: string
  wrap_iv: string
}

/** 'database.sqlite3' first, then 'files/...'. */
export interface BackupEntry {
  name: string
  bytes: Uint8Array
}

export type BackupFormatCode = 'not_backup' | 'truncated' | 'damaged'

export class BackupFormatError extends Error {
  readonly code: BackupFormatCode
  constructor(code: BackupFormatCode) {
    super(`Backup file: ${code}`)
    this.name = 'BackupFormatError'
    this.code = code
  }
}

const NEWLINE = 0x0a
/** Upper bound on the stored PBKDF2 count, so a crafted header cannot keep the worker busy for hours. */
const MAX_ITERATIONS = 10_000_000
/** AES-GCM: 12-byte IV plus 16-byte tag. */
const MIN_SEALED_BYTES = 28
const MAGIC_BYTES = new TextEncoder().encode(BACKUP_MAGIC)

const isBase64 = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value)
const isPositiveInt = (value: unknown, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max

function isHeader(value: unknown): value is BackupHeader {
  if (!value || typeof value !== 'object') return false
  const h = value as Record<string, unknown>
  const kdf = h.kdf as Record<string, unknown> | null | undefined
  return (
    h.format === 1 &&
    isPositiveInt(h.schema_version) &&
    typeof h.created_at === 'string' &&
    !Number.isNaN(Date.parse(h.created_at)) &&
    typeof h.app_version === 'string' &&
    !!kdf &&
    typeof kdf === 'object' &&
    isBase64(kdf.salt) &&
    isPositiveInt(kdf.iterations, MAX_ITERATIONS) &&
    isBase64(h.wrapped_key) &&
    isBase64(h.wrap_iv)
  )
}

/** Splits the file into its header and the sealed container. */
function split(file: Uint8Array): { header: BackupHeader; sealed: Uint8Array } {
  if (file.byteLength <= MAGIC_BYTES.length) throw new BackupFormatError('not_backup')
  for (let i = 0; i < MAGIC_BYTES.length; i++) if (file[i] !== MAGIC_BYTES[i]) throw new BackupFormatError('not_backup')
  if (file[MAGIC_BYTES.length] !== NEWLINE) throw new BackupFormatError('not_backup')

  const start = MAGIC_BYTES.length + 1
  const end = file.indexOf(NEWLINE, start)
  if (end < 0) throw new BackupFormatError('truncated')
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.subarray(start, end)))
  } catch {
    throw new BackupFormatError('not_backup')
  }
  if (!isHeader(parsed)) throw new BackupFormatError('not_backup')
  const sealed = file.subarray(end + 1)
  if (sealed.byteLength < MIN_SEALED_BYTES) throw new BackupFormatError('truncated')
  const { format, schema_version, created_at, app_version, kdf, wrapped_key, wrap_iv } = parsed
  return {
    header: { format, schema_version, created_at, app_version, kdf: { salt: kdf.salt, iterations: kdf.iterations }, wrapped_key, wrap_iv },
    sealed,
  }
}

function pack(entries: BackupEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const names = entries.map((e) => encoder.encode(e.name))
  const total = entries.reduce((sum, e, i) => sum + 4 + names[i]!.byteLength + 8 + e.bytes.byteLength, 0)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  let at = 0
  entries.forEach((entry, i) => {
    const name = names[i]!
    view.setUint32(at, name.byteLength, true)
    at += 4
    out.set(name, at)
    at += name.byteLength
    view.setBigUint64(at, BigInt(entry.bytes.byteLength), true)
    at += 8
    out.set(entry.bytes, at)
    at += entry.bytes.byteLength
  })
  return out
}

function unpack(container: Uint8Array): BackupEntry[] {
  const view = new DataView(container.buffer, container.byteOffset, container.byteLength)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const entries: BackupEntry[] = []
  let at = 0
  try {
    while (at < container.byteLength) {
      if (at + 4 > container.byteLength) throw new BackupFormatError('damaged')
      const nameLength = view.getUint32(at, true)
      at += 4
      if (nameLength === 0 || at + nameLength + 8 > container.byteLength) throw new BackupFormatError('damaged')
      const name = decoder.decode(container.subarray(at, at + nameLength))
      at += nameLength
      const size = view.getBigUint64(at, true)
      at += 8
      if (size > BigInt(container.byteLength - at)) throw new BackupFormatError('damaged')
      const length = Number(size)
      entries.push({ name, bytes: container.slice(at, at + length) })
      at += length
    }
  } catch (error) {
    if (error instanceof BackupFormatError) throw error
    throw new BackupFormatError('damaged') // invalid UTF-8 in a name
  }
  const names = new Set(entries.map((e) => e.name))
  if (entries.length === 0 || names.size !== entries.length) throw new BackupFormatError('damaged')
  return entries
}

export async function encodeBackup(header: BackupHeader, ring: KeyRing, entries: BackupEntry[]): Promise<Uint8Array> {
  if (!isHeader(header)) throw new TypeError('The backup header is incomplete.')
  if (entries.length === 0) throw new TypeError('A backup needs at least one entry.')
  const head = new TextEncoder().encode(`${BACKUP_MAGIC}\n${JSON.stringify(header)}\n`)
  const sealed = await encryptBytes(ring, pack(entries))
  const file = new Uint8Array(head.byteLength + sealed.byteLength)
  file.set(head, 0)
  file.set(sealed, head.byteLength)
  return file
}

/** Throws BackupFormatError 'not_backup' or 'truncated'. Reads only the plain header; needs no key. */
export function readHeader(file: Uint8Array): BackupHeader {
  return split(file).header
}

/**
 * Decrypts and unpacks every entry. Throws BackupFormatError: 'not_backup' or 'truncated' as readHeader does,
 * 'damaged' when the sealed part fails authentication (changed, cut, or another key) or does not unpack.
 */
export async function decodeBackup(file: Uint8Array, ring: KeyRing): Promise<BackupEntry[]> {
  const { sealed } = split(file)
  let container: Uint8Array
  try {
    container = await decryptBytes(ring, sealed)
  } catch {
    throw new BackupFormatError('damaged')
  }
  return unpack(container)
}

/** Base64 for the header's binary fields. */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** Throws BackupFormatError 'not_backup' for text that is not base64. */
export function fromBase64(text: string): Uint8Array {
  try {
    const binary = atob(text)
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
  } catch {
    throw new BackupFormatError('not_backup')
  }
}
