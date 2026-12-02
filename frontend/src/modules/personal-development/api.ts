import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → Skill, Course, LibraryItem, LearningSession (FR-DEV-001..003, FR-MEN-003). */
const common = {
  id: z.uuid(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
  minutes_total: z.number().int(),
  last_session_on: z.iso.date().nullable(),
}

export const skillSchema = z.object({
  ...common,
  name: z.string(),
  life_area: z.string().nullable(),
  current_level: z.number().int(),
  target_level: z.number().int(),
  notes: z.string().nullable(),
  archived_at: z.iso.datetime().nullable(),
})
export type Skill = z.infer<typeof skillSchema>

export const COURSE_STATUSES = ['planned', 'in_progress', 'completed', 'dropped'] as const
export const courseSchema = z.object({
  ...common,
  title: z.string(),
  provider: z.string().nullable(),
  url: z.string().nullable(),
  status: z.enum(COURSE_STATUSES),
  progress_mode: z.enum(['lessons', 'percent']),
  lessons_done: z.number().int().nullable(),
  lessons_total: z.number().int().nullable(),
  progress_percent: z.number().int().nullable(),
  percent: z.number().int().nullable(),
  started_on: z.iso.date().nullable(),
  finished_on: z.iso.date().nullable(),
})
export type Course = z.infer<typeof courseSchema>

export const LIBRARY_STATUSES = ['want', 'in_progress', 'finished', 'abandoned'] as const
export const ITEM_TYPES = ['book', 'audiobook', 'article', 'podcast', 'video', 'other'] as const
export const libraryItemSchema = z.object({
  ...common,
  title: z.string(),
  creator: z.string().nullable(),
  item_type: z.enum(ITEM_TYPES),
  status: z.enum(LIBRARY_STATUSES),
  progress_mode: z.enum(['pages', 'percent']),
  current_page: z.number().int().nullable(),
  total_pages: z.number().int().nullable(),
  progress_percent: z.number().int().nullable(),
  percent: z.number().int().nullable(),
  rating: z.number().int().nullable(),
  notes: z.string().nullable(),
})
export type LibraryItem = z.infer<typeof libraryItemSchema>

export const sessionSchema = z.object({
  id: z.uuid(),
  skill_id: z.uuid().nullable(),
  course_id: z.uuid().nullable(),
  library_item_id: z.uuid().nullable(),
  local_date: z.iso.date(),
  duration_minutes: z.number().int(),
  note: z.string().nullable(),
  created_at: z.iso.datetime(),
  version: z.number().int(),
})
export type LearningSession = z.infer<typeof sessionSchema>

export type GrowthKind = 'skills' | 'courses' | 'library-items'
const SCHEMAS = { skills: skillSchema, courses: courseSchema, 'library-items': libraryItemSchema } as const
export type GrowthItem<K extends GrowthKind> = z.infer<(typeof SCHEMAS)[K]>

export function useGrowth<K extends GrowthKind>(kind: K, archived = false) {
  return useQuery({
    queryKey: ['growth', kind, archived],
    queryFn: ({ signal }) =>
      apiRequest(`/${kind}${archived ? '?archived=1' : ''}`, { schema: envelope(z.array(SCHEMAS[kind] as unknown as z.ZodType<GrowthItem<K>>)), signal }).then((r) => r.data),
  })
}

function useGrowthMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => void qc.invalidateQueries({ queryKey: ['growth'] }) })
}

export function useSaveGrowth(kind: GrowthKind) {
  return useGrowthMutation(({ id, version, input }: { id?: string; version?: number; input: Record<string, unknown> }) =>
    id
      ? apiRequest(`/${kind}/${id}`, { method: 'PATCH', body: { ...input, version } })
      : apiRequest(`/${kind}`, { method: 'POST', body: input, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteGrowth(kind: GrowthKind) {
  return useGrowthMutation((id: string) => apiRequest(`/${kind}/${id}`, { method: 'DELETE' }))
}

export function useArchiveSkill() {
  return useGrowthMutation(({ id, archived }: { id: string; archived: boolean }) => apiRequest(`/skills/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST' }))
}

export function useLogSession() {
  return useGrowthMutation((input: { skill_id?: string; course_id?: string; library_item_id?: string; local_date: string; duration_minutes: number; note: string | null }) =>
    apiRequest('/learning-sessions', { method: 'POST', body: input, schema: envelope(sessionSchema), idempotencyKey: newIdempotencyKey() }),
  )
}
