import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → MoodCheckin, emotion tags (FR-EMO-001). Values are self-reports only. */
export const moodTagSchema = z.object({
  code: z.string().nullable(),
  emotion_tag_id: z.uuid().nullable(),
  name: z.string().nullable(),
})

export const moodCheckinSchema = z.object({
  id: z.uuid(),
  mood: z.number().int().min(1).max(5),
  label: z.enum(['Low', 'Meh', 'Okay', 'Good', 'Great']),
  note: z.string().nullable(),
  occurred_at: z.iso.datetime(),
  local_date: z.iso.date(),
  tags: z.array(moodTagSchema),
  version: z.number().int(),
})
export type MoodCheckin = z.infer<typeof moodCheckinSchema>

export const emotionTagsSchema = z.object({
  predefined: z.array(z.object({ code: z.string(), name: z.string() })),
  custom: z.array(z.object({ id: z.uuid(), name: z.string() })),
})
export type EmotionTags = z.infer<typeof emotionTagsSchema>

export const moodPage = z.object({ data: z.array(moodCheckinSchema), meta: cursorMeta })

export const MOOD_OPTIONS = [
  { value: 1, label: 'Low' },
  { value: 2, label: 'Meh' },
  { value: 3, label: 'Okay' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Great' },
] as const

export type TagRef = { code: string } | { emotion_tag_id: string }

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['mood'] })
  void qc.invalidateQueries({ queryKey: ['dashboard'] })
  void qc.invalidateQueries({ queryKey: ['gratitude'] })
}

export function useMoodCheckins() {
  return useQuery({
    queryKey: ['mood', 'list'],
    queryFn: ({ signal }) => apiRequest('/mood-checkins?per_page=20', { schema: moodPage, signal }).then((r) => r.data),
  })
}

export function useEmotionTags() {
  return useQuery({
    queryKey: ['mood', 'tags'],
    queryFn: ({ signal }) => apiRequest('/emotion-tags', { schema: envelope(emotionTagsSchema), signal }).then((r) => r.data),
    staleTime: 5 * 60_000,
  })
}

export interface MoodInput {
  mood: number
  note: string | null
  tags: TagRef[]
}

export function useSaveMood() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: MoodInput & { id?: string; version?: number }) => {
      const { id, version, ...body } = input
      return id
        ? apiRequest(`/mood-checkins/${id}`, { method: 'PATCH', body: { ...body, version }, schema: envelope(moodCheckinSchema) })
        : apiRequest('/mood-checkins', { method: 'POST', body, schema: envelope(moodCheckinSchema), idempotencyKey: newIdempotencyKey() })
    },
    onSettled: () => invalidate(qc),
  })
}

export function useDeleteMood() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/mood-checkins/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidate(qc),
  })
}

export function useAddEmotionTag() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => apiRequest('/emotion-tags', { method: 'POST', body: { name } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['mood', 'tags'] }),
  })
}
