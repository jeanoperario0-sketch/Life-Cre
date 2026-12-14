import { z } from 'zod'
import type { LocalRequest } from '@/local/router'
import type { LocalResponse } from '@/local/errors'

/**
 * Single entry point for HTTP calls to the Life OS API (ADR-0007, ADR-0014).
 * - Same-origin cookies + CSRF for the web app (ADR-0003).
 * - Parses the standard error envelope into ApiError.
 * - Validates success payloads with Zod when a schema is given.
 * Authorization is enforced by the server; nothing here is a security boundary.
 */

export const API_BASE = '/api/v1'

export type FieldErrors = Record<string, string[]>

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: FieldErrors
  readonly requestId?: string
  readonly retryAfterSeconds?: number
  /** On `version_conflict`: the record as currently saved (NFR-REL-003). */
  readonly current?: unknown

  constructor(init: {
    status: number
    code: string
    message: string
    fields?: FieldErrors
    requestId?: string
    retryAfterSeconds?: number
    current?: unknown
  }) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.fields = init.fields
    this.requestId = init.requestId
    this.retryAfterSeconds = init.retryAfterSeconds
    this.current = init.current
  }
}

const errorEnvelope = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
    request_id: z.string().optional(),
    current: z.unknown().optional(),
  }),
})

const GENERIC_MESSAGES: Record<number, string> = {
  401: 'Sign in to continue.',
  403: "You can't do that right now.",
  404: "We couldn't find that.",
  419: 'Your session expired. Try again.',
  429: 'Too many attempts. Try again in a minute.',
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined
}

let csrfRequest: Promise<void> | null = null

async function ensureCsrfCookie(): Promise<void> {
  if (readCookie('XSRF-TOKEN')) return
  csrfRequest ??= fetch('/sanctum/csrf-cookie', { credentials: 'same-origin' })
    .then((res) => {
      if (!res.ok) throw new ApiError({ status: res.status, code: 'csrf_unavailable', message: GENERIC_MESSAGES[419] })
    })
    .finally(() => {
      csrfRequest = null
    })
  return csrfRequest
}

export function toApiError(status: number, body: unknown, retryAfter?: string | null): ApiError {
  const parsed = errorEnvelope.safeParse(body)
  const retryAfterSeconds = retryAfter ? Number.parseInt(retryAfter, 10) || undefined : undefined
  if (parsed.success) {
    const { code, message, fields, request_id, current } = parsed.data.error
    return new ApiError({ status, code, message, fields, requestId: request_id, retryAfterSeconds, current })
  }
  return new ApiError({
    status,
    code: status >= 500 ? 'server_error' : 'unexpected_response',
    message: GENERIC_MESSAGES[status] ?? 'Something went wrong on our side. Try again.',
    retryAfterSeconds,
  })
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface RequestOptions<T> {
  method?: HttpMethod
  body?: unknown
  schema?: z.ZodType<T>
  signal?: AbortSignal
  /** Absolute path including /api/v1, for the few non-versioned routes. */
  rawPath?: boolean
  /** One key per user action; reused on retry so the server creates at most one record (ADR-0005). */
  idempotencyKey?: string
}

export type TransportRequest = LocalRequest & {
  signal?: AbortSignal
  /** `path` is absolute (it already includes /api/v1 where that applies). */
  rawPath?: boolean
  idempotencyKey?: string
}

/** How a request reaches the data: over HTTP (`fetchTransport`) or to the on-device worker (`localTransport`). */
export type ApiTransport = (req: TransportRequest) => Promise<LocalResponse>

/** HTTP path to the Laravel API: today's behavior, kept for MSW-based tests. */
export const fetchTransport: ApiTransport = async (req) => {
  const { method, body, signal, rawPath, idempotencyKey } = req
  const url = rawPath ? req.path : `${API_BASE}${req.path}`

  const send = async (): Promise<Response> => {
    if (method !== 'GET') await ensureCsrfCookie()
    const xsrf = readCookie('XSRF-TOKEN')
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
    // FormData (file uploads) sets its own multipart boundary.
    if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
    if (method !== 'GET' && xsrf) headers['X-XSRF-TOKEN'] = xsrf
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
    return fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      signal,
    })
  }

  let response: Response
  try {
    response = await send()
    if (response.status === 419 && method !== 'GET') {
      // CSRF token rotated or expired: fetch a fresh cookie once and retry.
      document.cookie = 'XSRF-TOKEN=; Max-Age=0; path=/'
      response = await send()
    }
  } catch (cause) {
    if (cause instanceof ApiError) throw cause
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError({ status: 0, code: 'network_error', message: "Can't reach Life OS. Check your connection and try again." })
  }

  const retryAfter = response.headers.get('Retry-After') ?? undefined
  if (response.status === 204 || (response.status === 202 && response.headers.get('content-length') === '0')) {
    return { status: 204, json: undefined, retryAfter }
  }

  let json: unknown = null
  const text = await response.text()
  if (text) {
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
  }
  return { status: response.status, json, retryAfter }
}

let transport: ApiTransport = fetchTransport

export function setApiTransport(t: ApiTransport): void {
  transport = t
}

export async function apiRequest<T = void>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const { method = 'GET', body, schema, signal, rawPath, idempotencyKey } = options

  let response: LocalResponse
  try {
    response = await transport({ method, path, body, signal, rawPath, idempotencyKey })
  } catch (cause) {
    if (cause instanceof ApiError) throw cause
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError({ status: 0, code: 'network_error', message: "Can't reach Life OS. Check your connection and try again." })
  }

  if (response.status === 204) return undefined as T

  const json = response.json ?? null
  if (response.status < 200 || response.status >= 300) throw toApiError(response.status, json, response.retryAfter)

  if (!schema) return json as T
  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    throw new ApiError({
      status: response.status,
      code: 'contract_mismatch',
      message: 'Life OS sent data this version of the app does not understand. Reload the page.',
    })
  }
  return parsed.data
}

/** Wraps a data schema in the success envelope `{ data, meta? }`. */
export function envelope<T extends z.ZodType>(data: T) {
  return z.object({
    data,
    meta: z.object({ request_id: z.string().optional() }).loose().optional(),
  })
}

export const cursorMeta = z.object({
  request_id: z.string().optional(),
  next_cursor: z.string().nullable(),
  per_page: z.number().int(),
})

/** A fresh key for one user action (creates only). */
export function newIdempotencyKey(): string {
  return `act-${crypto.randomUUID()}`
}
