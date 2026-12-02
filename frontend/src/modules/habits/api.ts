import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope, newIdempotencyKey } from '@/services/api-client'
import { ME_QUERY_KEY, meResponse } from '@/modules/auth/api'

/** Contract: docs/api/openapi.yaml → Habit (FR-HAB-001..006, ADR-0018). Streaks, rates and day status are computed by the server. */
export const HABIT_DAY_STATUSES = ['not_tracked', 'unscheduled', 'done', 'partial', 'skipped', 'pending', 'missed', 'open'] as const
export type HabitDayStatus = (typeof HABIT_DAY_STATUSES)[number]
const dayStatus = z.enum(HABIT_DAY_STATUSES)

export const SCHEDULE_TYPES = ['daily', 'weekdays', 'times_per_week'] as const
export type ScheduleType = (typeof SCHEDULE_TYPES)[number]

export const habitSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  life_area: z.string().nullable(),
  completion_type: z.enum(['check', 'count']),
  daily_target: z.number().int().nullable(),
  position: z.number().int().min(0),
  archived_at: z.iso.datetime().nullable(),
  version: z.number().int(),
  schedule: z.object({
    type: z.enum(SCHEDULE_TYPES),
    weekdays: z.array(z.number().int().min(1).max(7)).nullable(),
    times_per_week: z.number().int().nullable(),
    effective_from: z.iso.date(),
  }),
  reminder_times: z.array(z.string().regex(/^\d{2}:\d{2}$/)),
  day: z.object({ date: z.iso.date(), scheduled: z.boolean(), status: dayStatus, count: z.number().int().min(0) }),
  week: z.object({ done: z.number().int(), target: z.number().int() }).nullable(),
  recent: z.array(z.object({ date: z.iso.date(), status: dayStatus })),
  stats: z.object({
    streak_unit: z.enum(['days', 'weeks']),
    current_streak: z.number().int().nullable(),
    longest_streak: z.number().int().nullable(),
    rate_7: z.number().int().min(0).max(100).nullable(),
    rate_30: z.number().int().min(0).max(100).nullable(),
  }),
})
export type Habit = z.infer<typeof habitSchema>
export const habitList = envelope(z.array(habitSchema))
export const habitHistory = envelope(z.array(z.object({ date: z.iso.date(), status: dayStatus, count: z.number().int().min(0) })))
const habitResponse = envelope(habitSchema)

export interface ScheduleInput {
  type: ScheduleType
  weekdays?: number[] | null
  times_per_week?: number | null
}

export interface HabitInput {
  name: string
  description: string | null
  life_area: string | null
  daily_target?: number | null
}

export function useHabits(archived = false) {
  return useQuery({
    queryKey: ['habits', archived ? 'archived' : 'active'],
    queryFn: ({ signal }) => apiRequest(`/habits${archived ? '?archived=1' : ''}`, { schema: habitList, signal }).then((r) => r.data),
  })
}

/** Habit writes change Today too (FR-CORE-012), so both refetch. */
function useHabitMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['habits'] }), qc.invalidateQueries({ queryKey: ['dashboard', 'today'] })]),
  })
}

export function useCreateHabit() {
  return useHabitMutation((input: HabitInput & { completion_type: 'check' | 'count'; schedule: ScheduleInput }) =>
    apiRequest('/habits', { method: 'POST', body: input, schema: habitResponse, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useUpdateHabit() {
  return useHabitMutation(({ id, ...body }: HabitInput & { id: string; version: number }) =>
    apiRequest(`/habits/${id}`, { method: 'PATCH', body, schema: habitResponse }),
  )
}

/** FR-HAB-004: applies from today; past days keep their schedule. */
export function useChangeSchedule() {
  return useHabitMutation(({ id, schedule }: { id: string; schedule: ScheduleInput }) =>
    apiRequest(`/habits/${id}/schedule`, { method: 'PUT', body: schedule, schema: habitResponse }),
  )
}

export function useArchiveHabit() {
  return useHabitMutation(({ id, archived }: { id: string; archived: boolean }) =>
    apiRequest(`/habits/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST', schema: habitResponse }),
  )
}

export function useDeleteHabit() {
  return useHabitMutation((id: string) => apiRequest(`/habits/${id}`, { method: 'DELETE' }))
}

export function useReorderHabits() {
  return useHabitMutation((ids: string[]) => apiRequest('/habits/order', { method: 'PUT', body: { habit_ids: ids } }))
}

export function useSetHabitReminders() {
  return useHabitMutation(({ id, times }: { id: string; times: string[] }) =>
    apiRequest(`/habits/${id}/reminders`, { method: 'PUT', body: { times }, schema: habitResponse }),
  )
}

/**
 * One call for every day action (FR-HAB-002, ADR-0018). `count` sets a count habit's total for the day.
 * The cached list updates from the response, then lists and Today refetch.
 */
export type DayAction = { kind: 'complete'; count?: number } | { kind: 'uncomplete' } | { kind: 'skip' } | { kind: 'unskip' }

export function useHabitDay() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, date, action }: { id: string; date: string; action: DayAction }) => {
      const path = action.kind === 'skip' || action.kind === 'unskip' ? 'skips' : 'completions'
      const method = action.kind === 'complete' || action.kind === 'skip' ? 'PUT' : 'DELETE'
      const body = action.kind === 'complete' && action.count !== undefined ? { count: action.count } : undefined
      return apiRequest(`/habits/${id}/${path}/${date}`, { method, body, schema: habitResponse })
    },
    onSuccess: (res) => {
      if (res.data.day.date === res.data.recent.at(-1)?.date) {
        qc.setQueryData<Habit[]>(['habits', 'active'], (list) => list?.map((h) => (h.id === res.data.id ? res.data : h)))
      }
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['habits'] }), qc.invalidateQueries({ queryKey: ['dashboard', 'today'] })]),
  })
}

/** ADR-0018: the member decides whether streak numbers show. Stored on the profile. */
export function useShowStreaks() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ show, version }: { show: boolean; version: number }) =>
      apiRequest('/me', { method: 'PATCH', body: { show_streaks: show, version }, schema: meResponse }),
    onSuccess: (res) => qc.setQueryData(ME_QUERY_KEY, res.data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['habits'] }),
  })
}
