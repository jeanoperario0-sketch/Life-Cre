import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope } from '@/services/api-client'

/**
 * Contract: docs/api/openapi.yaml → PeriodReport (FR-RPT-001 weekly, EC-19 monthly).
 * Descriptive figures computed by the server from local dates. A null section means the area is hidden.
 */
export const reportSchema = z.object({
  kind: z.enum(['week', 'month']),
  period: z.object({
    key: z.string(),
    from: z.iso.date(),
    to: z.iso.date(),
    in_progress: z.boolean(),
    previous: z.string(),
    next: z.string().nullable(),
  }),
  time_zone: z.string(),
  week_start: z.number().int().min(1).max(7),
  habits: z.object({ done: z.number().int(), expected: z.number().int(), percent: z.number().int().nullable(), tracked: z.number().int() }).nullable(),
  mood: z.object({ checkins: z.number().int(), average: z.string().nullable() }).nullable(),
  sleep: z.object({ nights: z.number().int(), average_minutes: z.number().int().nullable() }).nullable(),
  water: z.object({ goal_met_days: z.number().int(), days: z.number().int() }).nullable(),
  spending: z
    .object({
      currency: z.string().regex(/^[A-Z]{3}$/),
      currency_minor_unit: z.number().int().nullable(),
      total_minor: z.number().int(),
      count: z.number().int(),
      categories: z.array(z.object({ category_id: z.uuid(), name: z.string(), amount_minor: z.number().int(), count: z.number().int(), percent: z.number().int() })),
    })
    .nullable(),
  journal: z.object({ entries: z.number().int() }).nullable(),
})
export type PeriodReport = z.infer<typeof reportSchema>

export type ReportRequest = { kind: 'week'; week: string | null } | { kind: 'month'; month: string | null }

export function useReport(request: ReportRequest) {
  const key = request.kind === 'week' ? request.week : request.month
  return useQuery<PeriodReport>({
    queryKey: ['reports', request.kind, key],
    queryFn: ({ signal }) => {
      const path = request.kind === 'week' ? '/reports/weekly' : '/reports/monthly'
      const query = key ? `?${request.kind}=${encodeURIComponent(key)}` : ''
      return apiRequest(`${path}${query}`, { schema: envelope(reportSchema), signal }).then((r) => r.data)
    },
    placeholderData: keepPreviousData,
  })
}
