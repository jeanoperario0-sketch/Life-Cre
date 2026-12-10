import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { apiRequest, envelope } from '@/services/api-client'
import { LOCK_QUERY_KEY } from '@/services/query-client'

export { LOCK_QUERY_KEY }

/** The on-device lock (worker routes under /local/lock; not part of the HTTP contract). */
export const AUTO_LOCK_CHOICES = [1, 5, 15, 30] as const
export type AutoLockMinutes = (typeof AUTO_LOCK_CHOICES)[number]

const autoLock = z.number().int().min(1)

export const lockStatusSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('no_pin'), auto_lock_minutes: autoLock }),
  z.object({ state: z.literal('locked'), retry_after_seconds: z.number().int().min(0), auto_lock_minutes: autoLock }),
  z.object({ state: z.literal('unlocked'), auto_lock_minutes: autoLock }),
])
export type LockStatus = z.infer<typeof lockStatusSchema>

const lockStatusResponse = envelope(lockStatusSchema)

export function useLockStatus(enabled = true) {
  return useQuery({
    queryKey: LOCK_QUERY_KEY,
    queryFn: ({ signal }) => apiRequest('/local/lock', { schema: lockStatusResponse, signal }).then((r) => r.data),
    enabled,
    staleTime: 0,
  })
}

export interface SetupInput {
  pin: string
  display_name: string
  currency: string
}

export function useSetup() {
  return useMutation({
    mutationFn: (input: SetupInput) => apiRequest('/local/lock/setup', { method: 'POST', body: input }),
  })
}

export function useUnlock() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (pin: string) =>
      apiRequest('/local/lock/unlock', { method: 'POST', body: { pin }, schema: lockStatusResponse }).then((r) => r.data),
    onSuccess: (status) => queryClient.setQueryData(LOCK_QUERY_KEY, status),
  })
}

/**
 * Locks now: the worker forgets the key first, then every cached response is dropped (nothing can refill the
 * cache from an unlocked worker), then the unlock screen opens. A failed lock request still clears and moves on.
 */
export function useLockNow() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useCallback(
    async (next?: string) => {
      await apiRequest('/local/lock/lock', { method: 'POST' }).catch(() => undefined)
      queryClient.clear()
      await navigate(next ? `/unlock?next=${encodeURIComponent(next)}` : '/unlock', { replace: true })
    },
    [queryClient, navigate],
  )
}

export function useChangePin() {
  return useMutation({
    mutationFn: (input: { current_pin: string; new_pin: string }) => apiRequest('/local/lock/change', { method: 'POST', body: input }),
  })
}

export function useSetAutoLock() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (minutes: AutoLockMinutes) => apiRequest('/local/settings/auto-lock', { method: 'PUT', body: { minutes } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LOCK_QUERY_KEY }),
  })
}
