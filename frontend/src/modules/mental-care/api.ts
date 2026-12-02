import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → FocusSession (FR-MEN-001). Timing is owned by the server. */
export const focusSessionSchema = z.object({
  id: z.uuid(),
  label: z.string().nullable(),
  planned_minutes: z.number().int().nullable(),
  state: z.enum(['running', 'paused', 'ended']),
  started_at: z.iso.datetime(),
  paused_at: z.iso.datetime().nullable(),
  ended_at: z.iso.datetime().nullable(),
  paused_seconds: z.number().int(),
  elapsed_seconds: z.number().int(),
  local_date: z.iso.date(),
  version: z.number().int(),
})
export type FocusSession = z.infer<typeof focusSessionSchema>

export const focusPage = z.object({ data: z.array(focusSessionSchema), meta: cursorMeta })
export const currentFocusResponse = envelope(focusSessionSchema.nullable())

export function useCurrentFocus() {
  return useQuery({
    queryKey: ['focus', 'current'],
    queryFn: ({ signal }) => apiRequest('/focus-sessions/current', { schema: currentFocusResponse, signal }).then((r) => r.data),
  })
}

export function useFocusHistory() {
  return useQuery({
    queryKey: ['focus', 'history'],
    queryFn: ({ signal }) => apiRequest('/focus-sessions?per_page=6', { schema: focusPage, signal }).then((r) => r.data),
  })
}

function useFocusMutation<T>(fn: (arg: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['focus'] }) })
}

export function useStartFocus() {
  return useFocusMutation((input: { label: string | null; planned_minutes: number | null }) =>
    apiRequest('/focus-sessions', { method: 'POST', body: input, schema: envelope(focusSessionSchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useFocusAction() {
  return useFocusMutation(({ id, action }: { id: string; action: 'pause' | 'resume' | 'stop' }) =>
    apiRequest(`/focus-sessions/${id}/${action}`, { method: 'POST', schema: envelope(focusSessionSchema) }),
  )
}

export function useDeleteFocus() {
  return useFocusMutation((id: string) => apiRequest(`/focus-sessions/${id}`, { method: 'DELETE' }))
}

/** mm:ss or h:mm:ss, always in the mono face. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`
}
