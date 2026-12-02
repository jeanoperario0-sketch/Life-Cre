import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → components.schemas.TodaySummary (FR-CORE-012). */
const habitItem = z.object({
  id: z.uuid(),
  name: z.string(),
  completion_type: z.enum(['check', 'count']),
  daily_target: z.number().int().nullable(),
  count: z.number().int().min(0),
  status: z.enum(['open', 'partial', 'done', 'skipped']),
  scheduled_time: z.string().regex(/^[0-2]\d:[0-5]\d$/).nullable(),
  completed_at: z.iso.datetime().nullable(),
})

export const todaySummarySchema = z.object({
  local_date: z.iso.date(),
  time_zone: z.string(),
  habits: z
    .object({
      due_count: z.number().int().min(0),
      completed_count: z.number().int().min(0),
      items: z.array(habitItem),
    })
    .nullable(),
  /** FR-CORE-012 (R2): open tasks due today, counts, and today's routine blocks. */
  plan: z
    .object({
      tasks: z.array(z.object({ id: z.uuid(), title: z.string(), due_time: z.string().regex(/^\d{2}:\d{2}$/).nullable(), priority: z.enum(['low', 'medium', 'high']) })),
      tasks_due_count: z.number().int().min(0),
      overdue_count: z.number().int().min(0),
      blocks: z.array(z.object({ id: z.uuid(), name: z.string(), start_time: z.string(), end_time: z.string(), continues_from_previous_day: z.boolean() })),
    })
    .nullable(),
  mood: z
    .object({
      latest: z.object({ mood: z.number().int().min(1).max(5), occurred_at: z.iso.datetime() }).nullable(),
    })
    .nullable(),
  water: z.object({ total_ml: z.number().int().min(0), goal_ml: z.number().int().min(1) }).nullable(),
  journal: z
    .object({
      entry_written: z.boolean(),
      prompt: z.object({ code: z.string(), text: z.string() }).nullable(),
    })
    .nullable(),
  money: z
    .object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      spent: z.object({ amount_minor: z.number().int().min(0), currency: z.string().regex(/^[A-Z]{3}$/) }),
    })
    .nullable(),
})

export type TodaySummary = z.infer<typeof todaySummarySchema>
export type TodayHabit = z.infer<typeof habitItem>

export const todayResponse = envelope(todaySummarySchema)

export function useTodaySummary() {
  return useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: ({ signal }) => apiRequest('/dashboard/today', { schema: todayResponse, signal }).then((r) => r.data),
  })
}
