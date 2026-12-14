import type { HttpMethod } from '@/services/api-client'
import type { Database } from './db/database'
import type { KeyRing } from './crypto/keys'
import { LocalError, toErrorResponse, type LocalResponse } from './errors'

export type { LocalResponse } from './errors'

export interface LocalRequest {
  method: HttpMethod
  /** e.g. '/habits?archived=1', without /api/v1 */
  path: string
  body?: unknown
}

export interface HandlerContext {
  db: Database
  params: Record<string, string>
  query: URLSearchParams
  body: unknown
  now: Date
  /** null while locked; handlers that need decryption throw 423 `locked`. */
  keys: KeyRing | null
}

export type Handler = (ctx: HandlerContext) => LocalResponse | Promise<LocalResponse>

/**
 * Runs before every matched handler with the route key, e.g. `GET /habits/:id`. Throw a LocalError to refuse.
 * Unknown routes never reach it, so they stay 501.
 */
export type Guard = (key: string, ctx: HandlerContext) => void

interface Route {
  key: string
  method: HttpMethod
  segments: string[]
  handler: Handler
}

const split = (path: string) => path.split('/').filter((s) => s !== '')

/**
 * The path as the router matches it: no query, no empty segments (so `//local//erase/?x=1` is `/local/erase`). Code
 * outside the router that recognises a request by its path uses this, so it can never disagree with dispatch.
 */
export function routePath(path: string): string {
  return `/${split(splitOnce(path, '?')[0]).join('/')}`
}

export class LocalRouter {
  private routes: Route[] = []
  private guards: Guard[] = []

  register(method: HttpMethod, pattern: string, handler: Handler): void {
    const segments = split(pattern)
    this.routes.push({ key: `${method} /${segments.join('/')}`, method, segments, handler })
  }

  guard(guard: Guard): void {
    this.guards.push(guard)
  }

  async dispatch(req: LocalRequest, base: Omit<HandlerContext, 'params' | 'query' | 'body'>): Promise<LocalResponse> {
    try {
      const [rawPath = '', search = ''] = splitOnce(req.path, '?')
      const parts = split(rawPath)
      for (const route of this.routes) {
        if (route.method !== req.method) continue
        const params = match(route.segments, parts)
        if (!params) continue
        const ctx: HandlerContext = { ...base, params, query: new URLSearchParams(search), body: req.body }
        for (const guard of this.guards) guard(route.key, ctx)
        return await route.handler(ctx)
      }
      throw new LocalError(501, 'not_available_offline', "This part of Life OS isn't available offline yet.")
    } catch (error) {
      return toErrorResponse(error)
    }
  }
}

function splitOnce(value: string, sep: string): [string, string] {
  const i = value.indexOf(sep)
  return i < 0 ? [value, ''] : [value.slice(0, i), value.slice(i + 1)]
}

function match(pattern: string[], parts: string[]): Record<string, string> | null {
  if (pattern.length !== parts.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i]!
    const part = parts[i]!
    if (p.startsWith(':')) {
      try {
        params[p.slice(1)] = decodeURIComponent(part)
      } catch {
        return null
      }
    } else if (p !== part) return null
  }
  return params
}
