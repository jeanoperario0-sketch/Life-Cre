import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → CareRoutine (FR-PHY-004, US-024). Completion is computed by the server. */
export const TIMES_OF_DAY = ['morning', 'midday', 'evening', 'night', 'any'] as const
export type TimeOfDay = (typeof TIMES_OF_DAY)[number]

export const careRoutineSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  time_of_day: z.enum(TIMES_OF_DAY),
  weekdays: z.array(z.number().int().min(1).max(7)),
  version: z.number().int(),
  date: z.iso.date(),
  scheduled: z.boolean(),
  reminder_times: z.array(z.string().regex(/^\d{2}:\d{2}$/)),
  steps: z.array(z.object({ id: z.uuid(), name: z.string(), position: z.number().int(), version: z.number().int(), checked: z.boolean() })),
  completion: z.object({ checked: z.number().int(), total: z.number().int(), percent: z.number().int() }),
})
export type CareRoutine = z.infer<typeof careRoutineSchema>
export const careRoutineList = envelope(z.array(careRoutineSchema))

const routineResponse = envelope(careRoutineSchema)

export function useCareRoutines(date: string) {
  return useQuery({
    queryKey: ['routines', date],
    queryFn: ({ signal }) => apiRequest(`/care-routines?date=${date}`, { schema: careRoutineList, signal }).then((r) => r.data),
  })
}

function useRoutineMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['routines'] }) })
}

export interface RoutineInput {
  name: string
  time_of_day: TimeOfDay
  weekdays: number[]
}

export function useCreateRoutine() {
  return useRoutineMutation((input: RoutineInput & { steps: string[] }) =>
    apiRequest('/care-routines', { method: 'POST', body: input, schema: routineResponse, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useUpdateRoutine() {
  return useRoutineMutation(({ id, ...body }: RoutineInput & { id: string; version: number }) =>
    apiRequest(`/care-routines/${id}`, { method: 'PATCH', body, schema: routineResponse }),
  )
}

export function useArchiveRoutine() {
  return useRoutineMutation((id: string) => apiRequest(`/care-routines/${id}/archive`, { method: 'POST' }))
}

export function useDeleteRoutine() {
  return useRoutineMutation((id: string) => apiRequest(`/care-routines/${id}`, { method: 'DELETE' }))
}

/** FR-NOT-002: replaces the routine's in-app reminder times; [] turns them off. */
export function useSetReminders() {
  return useRoutineMutation(({ id, times }: { id: string; times: string[] }) =>
    apiRequest(`/care-routines/${id}/reminders`, { method: 'PUT', body: { times }, schema: routineResponse }),
  )
}

export function useReorderSteps() {
  return useRoutineMutation(({ id, step_ids, version }: { id: string; step_ids: string[]; version: number }) =>
    apiRequest(`/care-routines/${id}/step-order`, { method: 'PUT', body: { step_ids, version }, schema: routineResponse }),
  )
}

export function useAddStep() {
  return useRoutineMutation(({ routineId, name }: { routineId: string; name: string }) =>
    apiRequest(`/care-routines/${routineId}/steps`, { method: 'POST', body: { name }, schema: routineResponse }),
  )
}

export function useRenameStep() {
  return useRoutineMutation(({ id, name, version }: { id: string; name: string; version: number }) =>
    apiRequest(`/care-routine-steps/${id}`, { method: 'PATCH', body: { name, version }, schema: routineResponse }),
  )
}

export function useRemoveStep() {
  return useRoutineMutation((id: string) => apiRequest(`/care-routine-steps/${id}`, { method: 'DELETE', schema: routineResponse }))
}

/** Check or uncheck a step on a local date; the cached day updates from the response, then refetches. */
export function useToggleStep(date: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ stepId, checked }: { stepId: string; checked: boolean }) =>
      apiRequest(`/care-routine-steps/${stepId}/checks/${date}`, { method: checked ? 'PUT' : 'DELETE', schema: routineResponse }),
    onSuccess: (res) =>
      qc.setQueryData<CareRoutine[]>(['routines', date], (list) => list?.map((r) => (r.id === res.data.id ? res.data : r))),
    onSettled: () => qc.invalidateQueries({ queryKey: ['routines'] }),
  })
}
