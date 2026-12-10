import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './api-client'

/** The on-device lock status (`GET /local/lock`). Read by the guards and the lock screens. */
export const LOCK_QUERY_KEY = ['local', 'lock'] as const

/**
 * Server state lives only in TanStack Query, in memory (ADR-0014).
 * No persistence plugin: member data never reaches device storage (OFF-002).
 * Any request answered 423 `locked` re-reads the lock status, so the guard moves to the unlock screen.
 */
export function createQueryClient(): QueryClient {
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'locked') void client.invalidateQueries({ queryKey: LOCK_QUERY_KEY })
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
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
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
