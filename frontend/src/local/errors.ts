import type { z } from 'zod'

export interface LocalResponse {
  status: number
  /** undefined for 204 */
  json: unknown
  /** Raw Retry-After header; only the HTTP transport sets it. */
  retryAfter?: string
}

export class LocalError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string[]>
  readonly current?: unknown

  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>, current?: unknown) {
    super(message)
    this.name = 'LocalError'
    this.status = status
    this.code = code
    this.fields = fields
    this.current = current
  }

  toResponse(): LocalResponse {
    const error: Record<string, unknown> = { code: this.code, message: this.message }
    if (this.fields) error.fields = this.fields
    if (this.current !== undefined) error.current = this.current
    return { status: this.status, json: { error } }
  }
}

export const ok = (data: unknown, meta?: object): LocalResponse => ({
  status: 200,
  json: meta ? { data, meta } : { data },
})
export const created = (data: unknown): LocalResponse => ({ status: 201, json: { data } })
export const noContent = (): LocalResponse => ({ status: 204, json: undefined })

export function validate<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body)
  if (result.success) return result.data
  const fields: Record<string, string[]> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.map(String).join('.')
    ;(fields[key] ??= []).push(issue.message)
  }
  throw new LocalError(422, 'validation_failed', 'Some fields need attention.', fields)
}

/**
 * SQLite result codes that mean a write could not be stored: SQLITE_FULL (13), SQLITE_IOERR_WRITE (778),
 * SQLITE_IOERR_FSYNC (1034) and SQLITE_IOERR_TRUNCATE (1546). Life OS's opfs-sahpool VFS answers a full device with a
 * plain SQLITE_IOERR (10) instead, which also covers errors that have nothing to do with space; that case is found
 * through the QuotaExceededError the database wrapper attaches as the error's `cause` (database.ts).
 */
const STORAGE_FULL_CODES = new Set([13, 778, 1034, 1546])
const STORAGE_FULL_TEXT = /\bSQLITE_(FULL|IOERR_WRITE|IOERR_FSYNC|IOERR_TRUNCATE)\b/

/**
 * SQLite or the browser reports the device out of space: by error name, SQLite result code or code name, or a
 * `cause` that does. Realm-safe: DOMExceptions may come from another global.
 */
export function isStorageFullError(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 3) return false
  const { name, message, resultCode, cause } = error as { name?: unknown; message?: unknown; resultCode?: unknown; cause?: unknown }
  if (name === 'QuotaExceededError') return true
  if (typeof resultCode === 'number' && STORAGE_FULL_CODES.has(resultCode)) return true
  if (typeof message === 'string' && STORAGE_FULL_TEXT.test(message)) return true
  return isStorageFullError(cause, depth + 1)
}

export function toErrorResponse(error: unknown): LocalResponse {
  if (error instanceof LocalError) return error.toResponse()
  if (isStorageFullError(error)) {
    return new LocalError(507, 'storage_full', 'Your device is out of space. Free some space, then try again.').toResponse()
  }
  return new LocalError(500, 'local_error', 'Something went wrong on this device. Try again.').toResponse()
}
