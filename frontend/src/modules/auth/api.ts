import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiError, apiRequest, envelope } from '@/services/api-client'

/** Contract: docs/api/openapi.yaml → components.schemas.Me */
export const moduleKey = z.enum(['self_care', 'habits', 'journal', 'money', 'plan', 'growth', 'insights'])
export type ModuleKey = z.infer<typeof moduleKey>

export const meSchema = z.object({
  id: z.uuid(),
  email: z.email(),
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
export const loginResponse = envelope(z.object({ two_factor: z.boolean() }))
export const forgotResponse = envelope(z.object({ status: z.literal('sent') }))
export const legalResponse = envelope(z.object({ terms_version: z.string(), privacy_version: z.string() }))

export const ME_QUERY_KEY = ['me'] as const

/** null = signed out (401). Other errors surface to the caller. */
export async function fetchMe(signal?: AbortSignal): Promise<Me | null> {
  try {
    const res = await apiRequest('/me', { schema: meResponse, signal })
    return res.data
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal), staleTime: 60_000 })
}

export interface LoginInput {
  email: string
  password: string
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: LoginInput) => apiRequest('/auth/login', { method: 'POST', body: input, schema: loginResponse }),
    onSuccess: (res) => {
      if (!res.data.two_factor) void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
    },
  })
}

export function useTwoFactorChallenge() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { code?: string; recovery_code?: string }) =>
      apiRequest('/auth/two-factor-challenge', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }),
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => apiRequest('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      // Drop every cached server response so no member data remains in memory after sign-out.
      queryClient.clear()
      queryClient.setQueryData(ME_QUERY_KEY, null)
    },
  })
}

export interface RegisterInput {
  display_name: string
  email: string
  password: string
  password_confirmation: string
  invitation_token?: string
  accepted_terms_version: string
  accepted_privacy_version: string
  time_zone?: string
  locale?: string
}

export function useRegister() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: RegisterInput) =>
      apiRequest('/auth/register', { method: 'POST', body: input, schema: meResponse }),
    onSuccess: (res) => queryClient.setQueryData(ME_QUERY_KEY, res.data),
  })
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: { email: string }) =>
      apiRequest('/auth/forgot-password', { method: 'POST', body: input, schema: forgotResponse }),
  })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (input: { token: string; email: string; password: string; password_confirmation: string }) =>
      apiRequest('/auth/reset-password', { method: 'POST', body: input }),
  })
}

export function useResendVerification() {
  return useMutation({
    mutationFn: () => apiRequest('/auth/email/verification-notification', { method: 'POST' }),
  })
}

export function useLegalVersions() {
  return useQuery({
    queryKey: ['legal', 'current'],
    queryFn: ({ signal }) => apiRequest('/legal/current', { schema: legalResponse, signal }).then((r) => r.data),
    staleTime: 5 * 60_000,
  })
}
