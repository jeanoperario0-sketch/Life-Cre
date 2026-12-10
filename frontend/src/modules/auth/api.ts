import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiError, apiRequest, envelope } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → components.schemas.Me */
export const moduleKey = z.enum(['self_care', 'habits', 'journal', 'money', 'plan', 'growth', 'insights'])
export type ModuleKey = z.infer<typeof moduleKey>

export const meSchema = z.object({
  id: z.uuid(),
  /** Always null on this device: there are no accounts, only a PIN (Life OS offline). */
  email: z.email().nullable(),
  display_name: z.string(),
  state: z.enum(['pending_verification', 'active', 'pending_deletion', 'disabled']),
  email_verified: z.boolean(),
  time_zone: z.string(),
  locale: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  /** ISO 4217 decimal places from the server (ADR-0021). Optional for older cached profiles; money screens fall back to Intl. */
  currency_minor_unit: z.number().int().min(0).max(4).optional(),
  week_start: z.number().int().min(1).max(7),
  theme: z.enum(['light', 'dark', 'system']),
  units: z.enum(['metric', 'imperial']),
  /** ADR-0018. Defaults to shown for older cached profiles. */
  show_streaks: z.boolean().default(true),
  visible_modules: z.array(moduleKey),
  two_factor_enabled: z.boolean().optional(),
  version: z.number().int().min(1).optional(),
})
export type Me = z.infer<typeof meSchema>

export const meResponse = envelope(meSchema)

export const ME_QUERY_KEY = ['me'] as const

/** null on 401 (the old HTTP API, signed out). Other errors, such as 423 `locked`, surface to the caller. */
export async function fetchMe(signal?: AbortSignal): Promise<Me | null> {
  try {
    const res = await apiRequest('/me', { schema: meResponse, signal })
    return res.data
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function useMe(enabled = true) {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal), staleTime: 60_000, enabled })
}
