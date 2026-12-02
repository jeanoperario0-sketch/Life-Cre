import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → GratitudeEntry (FR-EMO-002, stored as a journal entry; A-09). */
export const gratitudeEntrySchema = z.object({
  id: z.uuid(),
  items: z.array(z.string()).min(1).max(3),
  entry_date: z.iso.date(),
  mood_checkin_id: z.uuid().nullable(),
  created_at: z.iso.datetime(),
  version: z.number().int(),
})
export type GratitudeEntry = z.infer<typeof gratitudeEntrySchema>

export const gratitudePage = z.object({ data: z.array(gratitudeEntrySchema), meta: cursorMeta })

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['gratitude'] })
  void qc.invalidateQueries({ queryKey: ['dashboard'] })
}

export function useGratitudeEntries() {
  return useQuery({
    queryKey: ['gratitude', 'list'],
    queryFn: ({ signal }) => apiRequest('/gratitude-entries?per_page=10', { schema: gratitudePage, signal }).then((r) => r.data),
  })
}

export interface GratitudeInput {
  items: string[]
  mood_checkin_id: string | null
}

export function useSaveGratitude() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: GratitudeInput & { id?: string; version?: number }) => {
      const { id, version, ...body } = input
      return id
        ? apiRequest(`/gratitude-entries/${id}`, { method: 'PATCH', body: { ...body, version }, schema: envelope(gratitudeEntrySchema) })
        : apiRequest('/gratitude-entries', { method: 'POST', body, schema: envelope(gratitudeEntrySchema), idempotencyKey: newIdempotencyKey() })
    },
    onSettled: () => invalidate(qc),
  })
}

export function useDeleteGratitude() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest(`/gratitude-entries/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidate(qc),
  })
}

/* ---------------------------------------------------------------- Phase 09: entries, drafts, tags, templates, notes */

export const ENTRY_TYPES = ['free', 'gratitude', 'reflection'] as const
export type EntryType = (typeof ENTRY_TYPES)[number]

const tagRef = z.object({ id: z.uuid(), name: z.string() })
export type TagRef = z.infer<typeof tagRef>

/** Contract: docs/api/openapi.yaml → JournalEntrySummary. */
export const entrySummarySchema = z.object({
  id: z.uuid(),
  entry_type: z.enum(ENTRY_TYPES),
  entry_date: z.iso.date(),
  title: z.string().nullable(),
  preview: z.string(),
  tags: z.array(tagRef),
  mood_checkin_id: z.uuid().nullable(),
  attachment_count: z.number().int(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
})
export type EntrySummary = z.infer<typeof entrySummarySchema>

const attachmentSchema = z.object({
  id: z.uuid(),
  mime_type: z.string(),
  byte_size: z.number().int(),
  width_px: z.number().int().nullable(),
  height_px: z.number().int().nullable(),
  url: z.string(),
})
export type Attachment = z.infer<typeof attachmentSchema>

const answerSchema = z.object({ question: z.string(), answer: z.string() })
export type Answer = z.infer<typeof answerSchema>

/** Contract: docs/api/openapi.yaml → JournalEntry. */
export const entrySchema = entrySummarySchema.extend({
  body: z.string().nullable(),
  items: z.array(z.string()).nullable(),
  answers: z.array(answerSchema).nullable(),
  attachments: z.array(attachmentSchema),
})
export type Entry = z.infer<typeof entrySchema>

const searchMeta = z.object({ next_cursor: z.string().nullable(), per_page: z.number().int(), complete: z.boolean() })
export const entryPage = z.object({ data: z.array(entrySummarySchema), meta: cursorMeta })
export const entrySearchPage = z.object({ data: z.array(entrySummarySchema), meta: searchMeta })

export const draftSchema = z.object({
  journal_entry_id: z.uuid().nullable(),
  entry_type: z.enum(ENTRY_TYPES),
  entry_date: z.iso.date(),
  title: z.string().nullable(),
  body: z.string(),
  updated_at: z.iso.datetime(),
})
export type Draft = z.infer<typeof draftSchema>

export const templateSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  questions: z.array(z.string()),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
})
export type ReflectionTemplate = z.infer<typeof templateSchema>

export const tagSchema = z.object({ id: z.uuid(), name: z.string(), entry_count: z.number().int(), note_count: z.number().int() })
export type Tag = z.infer<typeof tagSchema>

export const noteSummarySchema = z.object({
  id: z.uuid(),
  title: z.string().nullable(),
  preview: z.string(),
  is_pinned: z.boolean(),
  tags: z.array(tagRef),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
})
export type NoteSummary = z.infer<typeof noteSummarySchema>
export const noteSchema = noteSummarySchema.extend({ body: z.string() })
export type Note = z.infer<typeof noteSchema>

export interface EntryFilters {
  type?: EntryType | ''
  tag_id?: string
  from?: string
  to?: string
}

function useJournalMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    // Not awaited: a deleted record must not unmount the open editor before its onSuccess runs.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['journal'] })
      void qc.invalidateQueries({ queryKey: ['gratitude'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

function query(f: EntryFilters): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v)
  return p.toString()
}

export function useEntries(filters: EntryFilters) {
  return useInfiniteQuery({
    queryKey: ['journal', 'entries', filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiRequest(`/journal-entries?${query(filters)}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`, { schema: entryPage, signal }),
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

/** FR-JRN-004: the words go in the request body, never the URL. */
export function useEntrySearch(q: string, filters: EntryFilters) {
  return useInfiniteQuery({
    queryKey: ['journal', 'search', q, filters],
    enabled: q.trim().length >= 2,
    // Phase 13: each page decrypts up to 2,000 entries on the server. Don't re-run every loaded page on window
    // focus or after 30 s; journal writes invalidate ['journal'], which still refreshes results.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiRequest('/journal-entries/search', { method: 'POST', body: { q, ...clean(filters), cursor: pageParam }, schema: entrySearchPage, signal }),
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

function clean(f: object): Record<string, string> {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>
}

export function useEntry(id: string | null) {
  return useQuery({
    queryKey: ['journal', 'entry', id],
    enabled: id !== null,
    queryFn: ({ signal }) => apiRequest(`/journal-entries/${id}`, { schema: envelope(entrySchema), signal }).then((r) => r.data),
  })
}

export interface EntryInput {
  entry_type?: EntryType
  entry_date?: string
  title?: string | null
  body?: string
  items?: string[]
  answers?: Answer[]
  tags?: string[]
  mood_checkin_id?: string | null
}

export function useSaveEntry() {
  return useJournalMutation(({ id, version, input }: { id?: string; version?: number; input: EntryInput }) =>
    id
      ? apiRequest(`/journal-entries/${id}`, { method: 'PATCH', body: { ...input, version }, schema: envelope(entrySchema) })
      : apiRequest('/journal-entries', { method: 'POST', body: input, schema: envelope(entrySchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteEntry() {
  return useJournalMutation((id: string) => apiRequest(`/journal-entries/${id}`, { method: 'DELETE' }))
}

/** FR-JRN-006: "new" or an entry id. */
export function useDraft(key: string) {
  return useQuery({
    queryKey: ['journal', 'draft', key],
    queryFn: ({ signal }) => apiRequest(`/journal-drafts/${key}`, { schema: envelope(draftSchema.nullable()), signal }).then((r) => r.data),
  })
}

export function useSaveDraft(key: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (draft: { entry_type: EntryType; entry_date: string; title: string | null; body: string }) =>
      apiRequest(`/journal-drafts/${key}`, { method: 'PUT', body: draft, schema: envelope(draftSchema) }).then((r) => r.data),
    onSuccess: (d) => qc.setQueryData(['journal', 'draft', key], d),
  })
}

export function useDiscardDraft(key: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiRequest(`/journal-drafts/${key}`, { method: 'DELETE' }),
    onSuccess: () => qc.setQueryData(['journal', 'draft', key], null),
  })
}

export function useAttach(entryId: string) {
  return useJournalMutation((file: File) => {
    const form = new FormData()
    form.append('file', file)
    return apiRequest(`/journal-entries/${entryId}/attachments`, { method: 'POST', body: form, schema: envelope(attachmentSchema) })
  })
}

export function useDetach(entryId: string) {
  return useJournalMutation((fileId: string) => apiRequest(`/journal-entries/${entryId}/attachments/${fileId}`, { method: 'DELETE' }))
}

export function useTags() {
  return useQuery({
    queryKey: ['journal', 'tags'],
    queryFn: ({ signal }) => apiRequest('/journal-tags', { schema: envelope(z.array(tagSchema)), signal }).then((r) => r.data),
  })
}

export function useDeleteTag() {
  return useJournalMutation((id: string) => apiRequest(`/journal-tags/${id}`, { method: 'DELETE' }))
}

export function useTemplates() {
  return useQuery({
    queryKey: ['journal', 'templates'],
    queryFn: ({ signal }) => apiRequest('/reflection-templates', { schema: envelope(z.array(templateSchema)), signal }).then((r) => r.data),
  })
}

export function useSaveTemplate() {
  return useJournalMutation(({ id, version, name, questions }: { id?: string; version?: number; name: string; questions: string[] }) =>
    id
      ? apiRequest(`/reflection-templates/${id}`, { method: 'PATCH', body: { name, questions, version }, schema: envelope(templateSchema) })
      : apiRequest('/reflection-templates', { method: 'POST', body: { name, questions }, schema: envelope(templateSchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteTemplate() {
  return useJournalMutation((id: string) => apiRequest(`/reflection-templates/${id}`, { method: 'DELETE' }))
}

export const notePage = z.object({ data: z.array(noteSummarySchema), meta: cursorMeta })
const noteSearchPage = z.object({ data: z.array(noteSummarySchema), meta: searchMeta })

export function useNotes(tagId: string) {
  return useInfiniteQuery({
    queryKey: ['journal', 'notes', tagId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiRequest(`/notes?${query({ tag_id: tagId })}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`, { schema: notePage, signal }),
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

export function useNoteSearch(q: string, tagId: string) {
  return useInfiniteQuery({
    queryKey: ['journal', 'note-search', q, tagId],
    enabled: q.trim().length >= 2,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiRequest('/notes/search', { method: 'POST', body: { q, ...clean({ tag_id: tagId }), cursor: pageParam }, schema: noteSearchPage, signal }),
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

export function useNote(id: string | null) {
  return useQuery({
    queryKey: ['journal', 'note', id],
    enabled: id !== null,
    queryFn: ({ signal }) => apiRequest(`/notes/${id}`, { schema: envelope(noteSchema), signal }).then((r) => r.data),
  })
}

export function useSaveNote() {
  return useJournalMutation(({ id, version, input }: { id?: string; version?: number; input: { title?: string | null; body?: string; is_pinned?: boolean; tags?: string[] } }) =>
    id
      ? apiRequest(`/notes/${id}`, { method: 'PATCH', body: { ...input, version }, schema: envelope(noteSchema) })
      : apiRequest('/notes', { method: 'POST', body: input, schema: envelope(noteSchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteNote() {
  return useJournalMutation((id: string) => apiRequest(`/notes/${id}`, { method: 'DELETE' }))
}
