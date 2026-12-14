import type { LocalClient, WorkerState } from '@/local/client'
import { UNAVAILABLE } from '@/local/protocol'
import type { LocalResponse } from '@/local/errors'
import { setApiTransport } from '@/services/api-client'
import { contractExample } from './contract'

/** Worker state most tests run under: data open, nothing restored. */
export const READY: WorkerState = { kind: 'ready', migration: { status: 'current', from: 1, to: 1 }, setup: true }

/** A local client that only reports a worker state. Requests go through whatever transport the test set. */
export function stubLocalClient(state: WorkerState = READY): LocalClient & { retries: number } {
  const client = {
    retries: 0,
    state: () => state,
    subscribe: () => () => {},
    request: async () => UNAVAILABLE,
    retry() {
      client.retries++
    },
  }
  return client
}

export type StubHandler = (body: unknown) => LocalResponse | Promise<LocalResponse>

const notAvailable: LocalResponse = {
  status: 501,
  json: { error: { code: 'not_available_offline', message: "This part of Life OS isn't available offline yet." } },
}

/**
 * Answers apiRequest from a table keyed `METHOD /path` (query string ignored), like the worker would.
 * Unknown keys answer 501. setup.ts restores fetchTransport after each test.
 */
export function stubTransport(routes: Record<string, StubHandler>) {
  const calls: { key: string; body: unknown }[] = []
  setApiTransport(async ({ method, path, body }) => {
    const key = `${method} ${path.split('?')[0]}`
    calls.push({ key, body })
    const handler = routes[key]
    return handler ? handler(body) : notAvailable
  })
  return { calls }
}

export const json = (data: unknown, status = 200): LocalResponse => ({ status, json: { data } })
export const empty = (): LocalResponse => ({ status: 204, json: undefined })

export const meExample = () => contractExample<{ data: Record<string, unknown> }>('/api/v1/me', 'get', '200').data
