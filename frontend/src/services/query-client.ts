import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './api-client'

/** The on-device lock status (`GET /local/lock`). Read by the guards and the lock screens. */
export const LOCK_QUERY_KEY = ['local', 'lock'] as const

/** Server-range answers that a retry cannot change. */
const NO_RETRY = new Set([501, 507])

const isLockKey = (key: readonly unknown[]) => key.length === LOCK_QUERY_KEY.length && key.every((part, i) => part === LOCK_QUERY_KEY[i])

/**
 * Drops every cached response and every remembered change (their inputs can hold PINs or entries) except the
 * lock status itself, which holds nothing personal and drives the move to the unlock screen. Every lock path calls it.
 */
export function clearMemberData(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => !isLockKey(query.queryKey) })
  client.getMutationCache().clear()
}

/**
 * Server state lives only in TanStack Query, in memory (ADR-0014).
 * No persistence plugin: member data never reaches device storage (OFF-002).
 * Any request answered 423 `locked` clears member data and re-reads the lock status, so the guard moves to the unlock screen.
 */
export function createQueryClient(): QueryClient {
  const onError = (error: unknown) => {
    if (!(error instanceof ApiError && error.code === 'locked')) return
    clearMemberData(client)
    void client.invalidateQueries({ queryKey: LOCK_QUERY_KEY })
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // Requests go to the on-device worker, so they never wait for the network.
      queries: {
        networkMode: 'always',
        staleTime: 30_000,
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
        // A 4xx, 501 (not available offline yet) or 507 (device full) answers the same however often it is asked.
        retry: (failureCount, error) => {
          if (error instanceof ApiError && ((error.status >= 400 && error.status < 500) || NO_RETRY.has(error.status))) return false
          return failureCount < 2
        },
      },
      mutations: {
        networkMode: 'always',
        retry: false,
      },
    },
  })
  return client
}
