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

/** SQLite or the browser reports the device out of space. Realm-safe: DOMExceptions may come from another global. */
export function isStorageFullError(error: unknown): boolean {
  const { name, message } = typeof error === 'object' && error !== null ? (error as { name?: unknown; message?: unknown }) : {}
  return (typeof message === 'string' && message.includes('SQLITE_FULL')) || name === 'QuotaExceededError'
}

export function toErrorResponse(error: unknown): LocalResponse {
  if (error instanceof LocalError) return error.toResponse()
  if (isStorageFullError(error)) {
    return new LocalError(507, 'storage_full', 'Your device is out of space. Free some space, then try again.').toResponse()
  }
  return new LocalError(500, 'local_error', 'Something went wrong on this device. Try again.').toResponse()
}
