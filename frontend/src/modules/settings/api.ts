import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope } from '@/services/api-client'

/** Backup, restore and erase (worker routes under /local; not part of the HTTP contract). */

export const BACKUP_STATUS_KEY = ['local', 'backup', 'status'] as const

const statusSchema = envelope(z.object({ last_backup_at: z.string().nullable(), reminder_due: z.boolean() }))
export type BackupStatus = z.infer<typeof statusSchema>['data']

const isBytes = (value: unknown): value is Uint8Array => Object.prototype.toString.call(value) === '[object Uint8Array]'
const exportSchema = envelope(z.object({ file_name: z.string(), bytes: z.custom<Uint8Array>(isBytes) }))
const inspectSchema = envelope(z.object({ created_at: z.string(), schema_version: z.number(), app_version: z.string() }))
export type BackupSummary = z.infer<typeof inspectSchema>['data']

export function useBackupStatus() {
  return useQuery({
    queryKey: BACKUP_STATUS_KEY,
    queryFn: ({ signal }) => apiRequest('/local/backup/status', { schema: statusSchema, signal }).then((r) => r.data),
  })
}

export function useExportBackup() {
  const queryClient = useQueryClient()
  return useMutation({
    // The file holds the whole database: do not keep it in the mutation cache once handed over.
    gcTime: 0,
    mutationFn: () => apiRequest('/local/backup/export', { method: 'POST', schema: exportSchema }).then((r) => r.data),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BACKUP_STATUS_KEY }),
  })
}

export function useInspectBackup() {
  return useMutation({
    gcTime: 0,
    mutationFn: (file: Uint8Array) => apiRequest('/local/backup/inspect', { method: 'POST', body: { file }, schema: inspectSchema }).then((r) => r.data),
  })
}

/** The page resets it once settled so the PIN and file do not stay in the mutation cache. */
export function useImportBackup() {
  return useMutation({
    gcTime: 0,
    mutationFn: (input: { file: Uint8Array; pin: string }) => apiRequest('/local/backup/import', { method: 'POST', body: input }),
  })
}

export function useEraseDevice() {
  return useMutation({
    mutationFn: () => apiRequest('/local/erase', { method: 'POST', body: { confirm: 'ERASE' } }),
  })
}
