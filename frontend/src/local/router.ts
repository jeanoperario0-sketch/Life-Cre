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

interface Route {
  method: HttpMethod
  segments: string[]
  handler: Handler
}

const split = (path: string) => path.split('/').filter((s) => s !== '')

export class LocalRouter {
  private routes: Route[] = []

  register(method: HttpMethod, pattern: string, handler: Handler): void {
    this.routes.push({ method, segments: split(pattern), handler })
  }

  async dispatch(req: LocalRequest, base: Omit<HandlerContext, 'params' | 'query' | 'body'>): Promise<LocalResponse> {
    try {
      const [rawPath = '', search = ''] = splitOnce(req.path, '?')
      const parts = split(rawPath)
      for (const route of this.routes) {
        if (route.method !== req.method) continue
        const params = match(route.segments, parts)
        if (!params) continue
        return await route.handler({ ...base, params, query: new URLSearchParams(search), body: req.body })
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
