import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './api-client'

/**
 * Server state lives only in TanStack Query, in memory (ADR-0014).
 * No persistence plugin: member data never reaches device storage (OFF-002).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
          return failureCount < 2
        },
      },
      mutations: {
        networkMode: 'online',
        retry: false,
      },
    },
  })
}
