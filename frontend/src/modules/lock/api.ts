import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { z } from 'zod'
import { ApiError, apiRequest, envelope } from '@/services/api-client'
import { clearMemberData, LOCK_QUERY_KEY } from '@/services/query-client'
import { requestPersistentStorageOnce } from '@/modules/settings/storage'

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

/** One read of the on-device lock status, outside a query (for example after a failed restore). */
export const readLockStatus = () => apiRequest('/local/lock', { schema: lockStatusResponse }).then((r) => r.data)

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

/*
 * PIN mutations use gcTime 0 and the pages reset them once settled: TanStack keeps a mutation's variables (here the
 * PIN) in the MutationCache for gcTime after it ends, and this way nothing holds a PIN once the request is done.
 */

/** A 409 `already_set_up` re-reads the lock status, so the guard moves on to unlock instead of a stuck setup. */
export function useSetup() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SetupInput) => apiRequest('/local/lock/setup', { method: 'POST', body: input }),
    gcTime: 0,
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'already_set_up') void queryClient.invalidateQueries({ queryKey: LOCK_QUERY_KEY })
    },
  })
}

export function useUnlock() {
  const queryClient = useQueryClient()
  return useMutation({
    gcTime: 0,
    mutationFn: (pin: string) =>
      apiRequest('/local/lock/unlock', { method: 'POST', body: { pin }, schema: lockStatusResponse }).then((r) => r.data),
    onSuccess: (status) => {
      queryClient.setQueryData(LOCK_QUERY_KEY, status)
      // First unlock on this device: ask the browser to keep Life OS data (asked once, never again).
      if (status.state === 'unlocked') void requestPersistentStorageOnce()
    },
  })
}

/** One lock request; a 423 means the worker is already locked, which is what was asked. */
const requestLock = () =>
  apiRequest('/local/lock/lock', { method: 'POST' }).then(
    () => true,
    (error: unknown) => error instanceof ApiError && error.code === 'locked',
  )

/**
 * Locks now. Only once the worker confirms (one retry) is member data dropped and the lock status set to locked;
 * the guard then opens the unlock screen with the current page as `next`. If the worker never confirms, nothing is
 * cleared or hidden as if locked: the member is told and stays where they are. Resolves to whether it locked.
 */
export function useLockNow() {
  const queryClient = useQueryClient()
  return useCallback(async (): Promise<boolean> => {
    const locked = (await requestLock()) || (await requestLock())
    if (!locked) {
      toast.error("Couldn't lock Life OS. Try again.")
      return false
    }
    clearMemberData(queryClient)
    queryClient.setQueryData<LockStatus>(LOCK_QUERY_KEY, (old) => ({
      state: 'locked',
      retry_after_seconds: 0,
      auto_lock_minutes: old?.auto_lock_minutes ?? 5,
    }))
    return true
  }, [queryClient])
}

export function useChangePin() {
  return useMutation({
    gcTime: 0,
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
