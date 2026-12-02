import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → components.schemas.Notification (FR-NOT-001). */
export const notificationSchema = z.object({
  id: z.uuid(),
  category: z.enum([
    'account_security',
    'habit_reminder',
    'routine_reminder',
    'task_reminder',
    'journal_prompt',
    'weekly_summary',
    'export_ready',
  ]),
  message_key: z.string(),
  data: z.object({ link: z.string().optional() }).loose(),
  read_at: z.iso.datetime().nullable(),
  created_at: z.iso.datetime(),
})
export type AppNotification = z.infer<typeof notificationSchema>

export const notificationsPage = z.object({ data: z.array(notificationSchema), meta: cursorMeta })
export const unreadCountResponse = envelope(z.object({ count: z.number().int().min(0) }))

/** Generic text only: notifications never carry member content (FR-NOT-006). */
const MESSAGES: Record<string, string> = {
  'habit_reminder.morning': 'Time for your morning habits',
  'habit_reminder.evening': 'Time for your evening habits',
  'habit_reminder.generic': 'You have habits to check off today',
  'routine_reminder.due': 'Time for your routine',
  'task_reminder.due': 'A task is due now',
  'routine_block.starting': 'A planned block is starting',
  'journal_prompt.daily': "Today's journal prompt is ready",
  'account_security.new_sign_in': 'New sign-in to your account',
  'account_security.password_changed': 'Your password was changed',
  'export_ready.ready': 'Your data export is ready to download',
  'weekly_summary.ready': 'Your weekly summary is ready',
}

export function notificationText(messageKey: string): string {
  return MESSAGES[messageKey] ?? 'You have a new notification'
}

export type InboxFilter = 'all' | 'unread'

export function useNotifications(filter: InboxFilter) {
  return useInfiniteQuery({
    queryKey: ['notifications', filter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ filter, per_page: '25' })
      if (pageParam) params.set('cursor', pageParam)
      return apiRequest(`/notifications?${params.toString()}`, { schema: notificationsPage, signal })
    },
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: ({ signal }) =>
      apiRequest('/notifications/unread-count', { schema: unreadCountResponse, signal }).then((r) => r.data.count),
    enabled,
    refetchInterval: 60_000,
  })
}

export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

/** Contract: NotificationPreference (FR-NOT-003). Email delivers security and export notices only (OQ-04). */
export const preferenceSchema = z.object({
  category: notificationSchema.shape.category,
  channel: z.enum(['in_app', 'email']),
  enabled: z.boolean(),
  locked: z.boolean(),
})
export type NotificationPreference = z.infer<typeof preferenceSchema>
const preferencesResponse = envelope(z.array(preferenceSchema))

/** Contract: QuietHours. Times are HH:MM local; an end earlier than the start crosses midnight. */
export const quietHoursSchema = z.object({ start: z.string().nullable(), end: z.string().nullable(), version: z.number().int().min(0) })
export type QuietHours = z.infer<typeof quietHoursSchema>

export function usePreferences() {
  return useQuery({
    queryKey: ['notification-preferences'],
    queryFn: ({ signal }) => apiRequest('/me/notification-preferences', { schema: preferencesResponse, signal }).then((r) => r.data),
  })
}

export function useSavePreference() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (p: Pick<NotificationPreference, 'category' | 'channel' | 'enabled'>) =>
      apiRequest('/me/notification-preferences', { method: 'PUT', body: { preferences: [p] }, schema: preferencesResponse }).then((r) => r.data),
    onSuccess: (data) => queryClient.setQueryData(['notification-preferences'], data),
  })
}

export function useQuietHours() {
  return useQuery({
    queryKey: ['quiet-hours'],
    queryFn: ({ signal }) => apiRequest('/me/quiet-hours', { schema: envelope(quietHoursSchema), signal }).then((r) => r.data),
  })
}

export function useSaveQuietHours() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: QuietHours) => apiRequest('/me/quiet-hours', { method: 'PUT', body: input, schema: envelope(quietHoursSchema) }).then((r) => r.data),
    onSuccess: (data) => queryClient.setQueryData(['quiet-hours'], data),
  })
}
