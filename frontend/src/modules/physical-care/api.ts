import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → WaterEntry, SleepLog (FR-PHY-001, FR-PHY-002). */
export const waterEntrySchema = z.object({
  id: z.uuid(),
  amount_ml: z.number().int(),
  local_date: z.iso.date(),
  occurred_at: z.iso.datetime(),
  version: z.number().int(),
})
export type WaterEntry = z.infer<typeof waterEntrySchema>

export const waterDaySchema = z.object({
  local_date: z.iso.date(),
  total_ml: z.number().int(),
  goal_ml: z.number().int(),
  goal_is_default: z.boolean(),
})
export type WaterDay = z.infer<typeof waterDaySchema>

export const sleepLogSchema = z.object({
  id: z.uuid(),
  bed_at: z.iso.datetime(),
  wake_at: z.iso.datetime(),
  local_date: z.iso.date(),
  duration_minutes: z.number().int(),
  quality: z.number().int().min(1).max(5),
  note: z.string().nullable(),
  version: z.number().int(),
})
export type SleepLog = z.infer<typeof sleepLogSchema>

export const waterPage = z.object({ data: z.array(waterEntrySchema), meta: cursorMeta })
export const sleepPage = z.object({ data: z.array(sleepLogSchema), meta: cursorMeta })

const KEYS = {
  waterDay: (date: string) => ['water', 'day', date] as const,
  waterEntries: (date: string) => ['water', 'entries', date] as const,
  sleep: ['sleep'] as const,
}

function invalidateSelfCare(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['water'] })
  void qc.invalidateQueries({ queryKey: ['sleep'] })
  void qc.invalidateQueries({ queryKey: ['dashboard'] })
}

export function useWaterDay(date: string) {
  return useQuery({
    queryKey: KEYS.waterDay(date),
    queryFn: ({ signal }) => apiRequest(`/water/day?date=${date}`, { schema: envelope(waterDaySchema), signal }).then((r) => r.data),
  })
}

export function useWaterEntries(date: string) {
  return useQuery({
    queryKey: KEYS.waterEntries(date),
    queryFn: ({ signal }) =>
      apiRequest(`/water-entries?from=${date}&to=${date}&per_page=100`, { schema: waterPage, signal }).then((r) => r.data),
  })
}

export function useAddWater() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { amount_ml: number; local_date?: string }) =>
      apiRequest('/water-entries', { method: 'POST', body: input, schema: envelope(waterEntrySchema), idempotencyKey: newIdempotencyKey() }),
    onSuccess: () => invalidateSelfCare(qc),
  })
}

export function useUpdateWater() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; amount_ml: number; version: number }) =>
      apiRequest(`/water-entries/${input.id}`, { method: 'PATCH', body: { amount_ml: input.amount_ml, version: input.version }, schema: envelope(waterEntrySchema) }),
    onSettled: () => invalidateSelfCare(qc),
  })
}

export function useDeleteWater() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/water-entries/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateSelfCare(qc),
  })
}

export function useSetWaterGoal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (daily_goal_ml: number) => apiRequest('/water/goal', { method: 'PUT', body: { daily_goal_ml } }),
    onSuccess: () => invalidateSelfCare(qc),
  })
}

export function useSleepLogs() {
  return useQuery({
    queryKey: KEYS.sleep,
    queryFn: ({ signal }) => apiRequest('/sleep-logs?per_page=14', { schema: sleepPage, signal }).then((r) => r.data),
  })
}

export interface SleepInput {
  bed_at: string
  wake_at: string
  quality: number
  note: string | null
}

export function useSaveSleep() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SleepInput & { id?: string; version?: number }) => {
      const { id, version, ...body } = input
      return id
        ? apiRequest(`/sleep-logs/${id}`, { method: 'PATCH', body: { ...body, version }, schema: envelope(sleepLogSchema) })
        : apiRequest('/sleep-logs', { method: 'POST', body, schema: envelope(sleepLogSchema), idempotencyKey: newIdempotencyKey() })
    },
    onSettled: () => invalidateSelfCare(qc),
  })
}

export function useDeleteSleep() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/sleep-logs/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidateSelfCare(qc),
  })
}

/** Contract: docs/api/openapi.yaml → Activity (FR-PHY-003). */
export const ACTIVITY_INTENSITIES = ['low', 'moderate', 'high'] as const

export const activitySchema = z.object({
  id: z.uuid(),
  type_code: z.string().nullable(),
  custom_type_id: z.uuid().nullable(),
  type_name: z.string().nullable(),
  started_at: z.iso.datetime(),
  local_date: z.iso.date(),
  duration_minutes: z.number().int(),
  distance_m: z.number().int().nullable(),
  intensity: z.enum(ACTIVITY_INTENSITIES),
  note: z.string().nullable(),
  version: z.number().int(),
})
export type Activity = z.infer<typeof activitySchema>

export const activityPage = z.object({ data: z.array(activitySchema), meta: cursorMeta })
export const activityTypesSchema = z.object({
  predefined: z.array(z.object({ code: z.string(), name: z.string() })),
  custom: z.array(z.object({ id: z.uuid(), name: z.string() })),
})

export function useActivities() {
  return useQuery({
    queryKey: ['activity', 'list'],
    queryFn: ({ signal }) => apiRequest('/activities?per_page=10', { schema: activityPage, signal }).then((r) => r.data),
  })
}

export function useActivityTypes() {
  return useQuery({
    queryKey: ['activity', 'types'],
    queryFn: ({ signal }) => apiRequest('/activity-types', { schema: envelope(activityTypesSchema), signal }).then((r) => r.data),
    staleTime: 5 * 60_000,
  })
}

export interface ActivityInput {
  type_code: string | null
  custom_type_id: string | null
  started_at: string
  duration_minutes: number
  distance_m: number | null
  intensity: (typeof ACTIVITY_INTENSITIES)[number]
  note: string | null
}

export function useSaveActivity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: ActivityInput & { id?: string; version?: number }) => {
      const { id, version, ...body } = input
      return id
        ? apiRequest(`/activities/${id}`, { method: 'PATCH', body: { ...body, version }, schema: envelope(activitySchema) })
        : apiRequest('/activities', { method: 'POST', body, schema: envelope(activitySchema), idempotencyKey: newIdempotencyKey() })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['activity'] }),
  })
}

export function useDeleteActivity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/activities/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity'] }),
  })
}

export function useAddActivityType() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => apiRequest('/activity-types', { method: 'POST', body: { name } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity', 'types'] }),
  })
}

/** Contract: docs/api/openapi.yaml → Meal (FR-PHY-005). Notes only; no nutrient values. */
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const

export const mealSchema = z.object({
  id: z.uuid(),
  meal_type: z.enum(MEAL_TYPES),
  eaten_at: z.iso.datetime(),
  local_date: z.iso.date(),
  description: z.string(),
  version: z.number().int(),
})
export type Meal = z.infer<typeof mealSchema>
export const mealPage = z.object({ data: z.array(mealSchema), meta: cursorMeta })

export function useMeals() {
  return useQuery({
    queryKey: ['meals', 'list'],
    queryFn: ({ signal }) => apiRequest('/meals?per_page=10', { schema: mealPage, signal }).then((r) => r.data),
  })
}

export interface MealInput {
  meal_type: Meal['meal_type']
  eaten_at: string
  description: string
}

export function useSaveMeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: MealInput & { id?: string; version?: number }) => {
      const { id, version, ...body } = input
      return id
        ? apiRequest(`/meals/${id}`, { method: 'PATCH', body: { ...body, version }, schema: envelope(mealSchema) })
        : apiRequest('/meals', { method: 'POST', body, schema: envelope(mealSchema), idempotencyKey: newIdempotencyKey() })
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['meals'] }),
  })
}

export function useDeleteMeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/meals/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['meals'] }),
  })
}
