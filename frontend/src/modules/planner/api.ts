import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/**
 * Contract: docs/api/openapi.yaml → Task, PlannerDay, CalendarRange, RoutineBlock, Event (FR-PLAN-001..005).
 * Occurrences of repeating events are expanded by the server in the member's zone (EC-02).
 */
export const PRIORITIES = ['low', 'medium', 'high'] as const
export type Priority = (typeof PRIORITIES)[number]
export const TASK_REPEATS = ['daily', 'weekly', 'monthly'] as const
export type TaskRepeat = (typeof TASK_REPEATS)[number]
export const EVENT_REPEATS = ['none', 'daily', 'weekly', 'monthly'] as const
export type EventRepeat = (typeof EVENT_REPEATS)[number]

const hhmm = z.string().regex(/^\d{2}:\d{2}$/)

export const taskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  notes: z.string().nullable(),
  due_date: z.iso.date().nullable(),
  due_time: hhmm.nullable(),
  priority: z.enum(PRIORITIES),
  status: z.enum(['open', 'done']),
  completed_at: z.iso.datetime().nullable(),
  recurrence: z.enum(TASK_REPEATS).nullable(),
  reminder: z.boolean(),
  version: z.number().int(),
})
export type Task = z.infer<typeof taskSchema>
export const taskPage = z.object({ data: z.array(taskSchema), meta: cursorMeta })
const taskResponse = envelope(taskSchema)
export const completeTaskResponse = z.object({ data: taskSchema, meta: z.object({ next_task: taskSchema.nullable() }).loose() })

export const plannerTaskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  due_date: z.iso.date().nullable(),
  due_time: hhmm.nullable(),
  priority: z.enum(PRIORITIES),
  status: z.enum(['open', 'done']),
  recurrence: z.enum(TASK_REPEATS).nullable(),
})
export type PlannerTask = z.infer<typeof plannerTaskSchema>

export const plannerBlockSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  life_area: z.string().nullable(),
  start_time: hhmm,
  end_time: hhmm,
  weekdays: z.array(z.number().int().min(1).max(7)),
  crosses_midnight: z.boolean(),
  continues_from_previous_day: z.boolean().optional(),
})
export type PlannerBlock = z.infer<typeof plannerBlockSchema>

export const occurrenceSchema = z.object({
  event_id: z.uuid(),
  occurrence_date: z.iso.date(),
  title: z.string(),
  is_all_day: z.boolean(),
  start_date: z.iso.date().nullable(),
  end_date: z.iso.date().nullable(),
  starts_at: z.iso.datetime().nullable(),
  ends_at: z.iso.datetime().nullable(),
  recurrence: z.enum(EVENT_REPEATS),
  is_changed: z.boolean(),
})
export type Occurrence = z.infer<typeof occurrenceSchema>

export const plannerDaySchema = z.object({
  date: z.iso.date(),
  is_today: z.boolean(),
  overdue: z.array(plannerTaskSchema),
  tasks: z.array(plannerTaskSchema),
  habits: z.object({
    due_count: z.number().int().min(0),
    items: z.array(z.object({ id: z.uuid(), name: z.string(), status: z.enum(['done', 'partial', 'skipped', 'pending', 'missed', 'open', 'upcoming']) })),
  }),
  blocks: z.array(plannerBlockSchema),
  events: z.array(occurrenceSchema),
})
export type PlannerDay = z.infer<typeof plannerDaySchema>
export const plannerDayResponse = envelope(plannerDaySchema)

export const calendarSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  tasks: z.array(plannerTaskSchema),
  blocks: z.array(plannerBlockSchema),
  events: z.array(occurrenceSchema),
})
export type CalendarRange = z.infer<typeof calendarSchema>
export const calendarResponse = envelope(calendarSchema)

export const routineBlockSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  life_area: z.string().nullable(),
  start_time: hhmm,
  end_time: hhmm,
  weekdays: z.array(z.number().int().min(1).max(7)),
  crosses_midnight: z.boolean(),
  reminder: z.boolean(),
  archived_at: z.iso.datetime().nullable(),
  version: z.number().int(),
})
export type RoutineBlock = z.infer<typeof routineBlockSchema>
export const routineBlockList = envelope(z.array(routineBlockSchema))
const blockResponse = envelope(routineBlockSchema)

export const eventSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  is_all_day: z.boolean(),
  starts_at: z.iso.datetime().nullable(),
  ends_at: z.iso.datetime().nullable(),
  start_date: z.iso.date().nullable(),
  end_date: z.iso.date().nullable(),
  time_zone: z.string(),
  recurrence: z.enum(EVENT_REPEATS),
  recurrence_until: z.iso.date().nullable(),
  previous_event_id: z.uuid().nullable(),
  version: z.number().int(),
})
export type CalendarEvent = z.infer<typeof eventSchema>
export const eventResponse = envelope(eventSchema)

export interface TaskInput {
  title: string
  notes: string | null
  due_date: string | null
  due_time: string | null
  priority: Priority
  recurrence: TaskRepeat | null
  reminder: boolean
}

export interface BlockInput {
  name: string
  life_area: string | null
  start_time: string
  end_time: string
  weekdays: number[]
}

export type EventInput =
  | { title: string; is_all_day: false; starts_at: string; ends_at: string; recurrence: EventRepeat; recurrence_until: string | null }
  | { title: string; is_all_day: true; start_date: string; end_date: string; recurrence: EventRepeat; recurrence_until: string | null }

export type EventScope = 'all' | 'this' | 'following'

export function usePlannerDay(date: string) {
  return useQuery({
    queryKey: ['planner', 'day', date],
    queryFn: ({ signal }) => apiRequest(`/planner/day?date=${date}`, { schema: plannerDayResponse, signal }).then((r) => r.data),
  })
}

export function useCalendar(from: string, to: string) {
  return useQuery({
    queryKey: ['planner', 'calendar', from, to],
    queryFn: ({ signal }) => apiRequest(`/calendar?from=${from}&to=${to}`, { schema: calendarResponse, signal }).then((r) => r.data),
  })
}

/** Open tasks with no date (FR-PLAN-001). First 100; the planner shows them under the day. */
export function useUndatedTasks() {
  return useQuery({
    queryKey: ['planner', 'tasks', 'undated'],
    queryFn: ({ signal }) => apiRequest('/tasks?view=undated&per_page=100', { schema: taskPage, signal }).then((r) => r.data),
  })
}

/** Open tasks with a date, soonest first. First 100 (for pickers such as linking a task to a goal). */
export function useUpcomingTasks() {
  return useQuery({
    queryKey: ['planner', 'tasks', 'upcoming'],
    queryFn: ({ signal }) => apiRequest('/tasks?view=upcoming&per_page=100', { schema: taskPage, signal }).then((r) => r.data),
  })
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey: ['planner', 'task', id],
    enabled: id !== null,
    queryFn: ({ signal }) => apiRequest(`/tasks/${id}`, { schema: taskResponse, signal }).then((r) => r.data),
  })
}

export function useRoutineBlocks(archived = false) {
  return useQuery({
    queryKey: ['planner', 'blocks', archived ? 'archived' : 'active'],
    queryFn: ({ signal }) => apiRequest(`/routine-blocks${archived ? '?archived=1' : ''}`, { schema: routineBlockList, signal }).then((r) => r.data),
  })
}

export function useEvent(id: string | null) {
  return useQuery({
    queryKey: ['planner', 'event', id],
    enabled: id !== null,
    queryFn: ({ signal }) => apiRequest(`/events/${id}`, { schema: eventResponse, signal }).then((r) => r.data),
  })
}

/** Planner writes change the day, the calendar, Today (FR-CORE-012) and goal links, so all refetch. */
/**
 * Refetches are started but not awaited. Archiving or deleting removes the record an open dialog reads;
 * if the mutation waited for the refetch, the dialog's form would unmount first and the caller's
 * onSuccess (toast, close) would never run.
 */
function usePlannerMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['planner'] })
      void qc.invalidateQueries({ queryKey: ['dashboard', 'today'] })
      void qc.invalidateQueries({ queryKey: ['goals'] })
    },
  })
}

export function useCreateTask() {
  return usePlannerMutation((input: TaskInput) =>
    apiRequest('/tasks', { method: 'POST', body: input, schema: taskResponse, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useUpdateTask() {
  return usePlannerMutation(({ id, ...body }: TaskInput & { id: string; version: number }) =>
    apiRequest(`/tasks/${id}`, { method: 'PATCH', body, schema: taskResponse }),
  )
}

/** FR-PLAN-005: a repeating task returns the next one in `meta.next_task`. */
export function useCompleteTask() {
  return usePlannerMutation(({ id, done }: { id: string; done: boolean }) =>
    done
      ? apiRequest(`/tasks/${id}/complete`, { method: 'POST', schema: completeTaskResponse })
      : apiRequest(`/tasks/${id}/reopen`, { method: 'POST', schema: taskResponse }).then((r) => ({ ...r, meta: { next_task: null } })),
  )
}

export function useDeleteTask() {
  return usePlannerMutation((id: string) => apiRequest(`/tasks/${id}`, { method: 'DELETE' }))
}

export function useSaveBlock() {
  return usePlannerMutation(async ({ id, version, reminder, ...body }: BlockInput & { id?: string; version?: number; reminder: boolean }) => {
    const saved = id
      ? await apiRequest(`/routine-blocks/${id}`, { method: 'PATCH', body: { ...body, version }, schema: blockResponse })
      : await apiRequest('/routine-blocks', { method: 'POST', body, schema: blockResponse, idempotencyKey: newIdempotencyKey() })
    if (saved.data.reminder === reminder) return saved
    return apiRequest(`/routine-blocks/${saved.data.id}/reminder`, { method: 'PUT', body: { enabled: reminder }, schema: blockResponse })
  })
}

/** Archive hides the block from the planner and pauses its reminder; restore brings both back (FR-PLAN-003). */
export function useArchiveBlock() {
  return usePlannerMutation(({ id, archived }: { id: string; archived: boolean }) =>
    apiRequest(`/routine-blocks/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST', schema: blockResponse }),
  )
}

export function useDeleteBlock() {
  return usePlannerMutation((id: string) => apiRequest(`/routine-blocks/${id}`, { method: 'DELETE' }))
}

export function useCreateEvent() {
  return usePlannerMutation((input: EventInput) =>
    apiRequest('/events', { method: 'POST', body: input, schema: eventResponse, idempotencyKey: newIdempotencyKey() }),
  )
}

/** US-073: `this` changes one occurrence, `following` splits the series at `occurrence_date`. */
export function useUpdateEvent() {
  return usePlannerMutation(
    ({ id, version, scope, occurrence_date, input }: { id: string; version: number; scope: EventScope; occurrence_date: string | null; input: EventInput }) =>
      apiRequest(`/events/${id}`, {
        method: 'PATCH',
        body: { ...input, version, scope, ...(scope === 'all' ? {} : { occurrence_date }) },
        schema: eventResponse,
      }),
  )
}

export function useDeleteEvent() {
  return usePlannerMutation(({ id, scope, occurrence_date }: { id: string; scope: EventScope; occurrence_date: string | null }) =>
    apiRequest(`/events/${id}?scope=${scope}${scope === 'all' ? '' : `&occurrence_date=${occurrence_date}`}`, { method: 'DELETE' }),
  )
}
