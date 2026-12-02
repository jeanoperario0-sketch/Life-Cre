import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, cursorMeta, envelope, newIdempotencyKey } from '@/services/api-client'

/**
 * Contract: docs/api/openapi.yaml → tag Finance (FR-FIN-001..007, ADR-0021).
 * Amounts are sent as decimal strings and come back as exact integer minor units. The app never does float maths on money.
 */
export type RecordKind = 'expenses' | 'incomes'
export type CategoryKind = 'expense' | 'income'
export const CATEGORY_KIND: Record<RecordKind, CategoryKind> = { expenses: 'expense', incomes: 'income' }

const currency = z.string().regex(/^[A-Z]{3}$/)

export const categorySchema = z.object({
  id: z.uuid(),
  kind: z.enum(['expense', 'income']),
  name: z.string(),
  is_default: z.boolean(),
  position: z.number().int(),
  record_count: z.number().int(),
  version: z.number().int(),
})
export type FinanceCategory = z.infer<typeof categorySchema>

export const moneyRecordSchema = z.object({
  id: z.uuid(),
  category: z.object({ id: z.uuid(), name: z.string() }),
  amount_minor: z.number().int(),
  amount: z.string(),
  currency,
  local_date: z.iso.date(),
  note: z.string().nullable(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
})
export type MoneyRecord = z.infer<typeof moneyRecordSchema>
export const moneyRecordPage = z.object({ data: z.array(moneyRecordSchema), meta: cursorMeta })

export const budgetSchema = z.object({
  id: z.uuid(),
  category_id: z.uuid().nullable(),
  category_name: z.string().nullable(),
  effective_from_month: z.string(),
  amount_minor: z.number().int(),
  spent_minor: z.number().int(),
  remaining_minor: z.number().int(),
  over_minor: z.number().int(),
  percent_spent: z.number().int().nullable(),
  state: z.enum(['under', 'reached', 'over']),
  currency,
  version: z.number().int(),
})
export type BudgetStatus = z.infer<typeof budgetSchema>

const sectionSchema = z.object({
  total_minor: z.number().int(),
  count: z.number().int(),
  categories: z.array(z.object({ category_id: z.uuid(), name: z.string(), amount_minor: z.number().int(), count: z.number().int(), percent: z.number().int().nullable() })),
})
export type FinanceSection = z.infer<typeof sectionSchema>

export const summarySchema = z.object({
  month: z.string(),
  currency,
  currency_minor_unit: z.number().int(),
  spending: sectionSchema,
  income: sectionSchema,
  income_minus_spending_minor: z.number().int(),
  budgets: z.array(budgetSchema),
})
export type FinanceSummary = z.infer<typeof summarySchema>

export const contributionSchema = z.object({
  id: z.uuid(),
  amount_minor: z.number().int(),
  amount: z.string(),
  currency,
  local_date: z.iso.date(),
  note: z.string().nullable(),
  created_at: z.iso.datetime(),
  version: z.number().int(),
})
export const savingsGoalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  target_amount_minor: z.number().int(),
  target_amount: z.string(),
  currency,
  target_date: z.iso.date().nullable(),
  archived_at: z.iso.datetime().nullable(),
  saved_minor: z.number().int(),
  remaining_minor: z.number().int(),
  percent: z.number().int(),
  reached: z.boolean(),
  contribution_count: z.number().int(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
  contributions: z.array(contributionSchema).nullable().optional(),
})
export type SavingsGoal = z.infer<typeof savingsGoalSchema>

const FINANCE = ['finance'] as const

export function useFinanceSummary(month: string) {
  return useQuery({
    queryKey: [...FINANCE, 'summary', month],
    queryFn: ({ signal }) => apiRequest(`/finance/summary?month=${month}`, { schema: envelope(summarySchema), signal }).then((r) => r.data),
  })
}

export function useCategories(kind: CategoryKind) {
  return useQuery({
    queryKey: [...FINANCE, 'categories', kind],
    queryFn: ({ signal }) => apiRequest(`/finance-categories?kind=${kind}`, { schema: envelope(z.array(categorySchema)), signal }).then((r) => r.data),
  })
}

export function useMoneyRecords(kind: RecordKind, month: string) {
  return useInfiniteQuery({
    queryKey: [...FINANCE, kind, month],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiRequest(`/${kind}?month=${month}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`, { schema: moneyRecordPage, signal }),
    getNextPageParam: (last) => last.meta.next_cursor,
  })
}

export function useBudgets(month: string) {
  return useQuery({
    queryKey: [...FINANCE, 'budgets', month],
    queryFn: ({ signal }) => apiRequest(`/budgets?month=${month}`, { schema: envelope(z.array(budgetSchema)), signal }).then((r) => r.data),
  })
}

export function useSavingsGoals(archived = false) {
  return useQuery({
    queryKey: [...FINANCE, 'savings', archived],
    queryFn: ({ signal }) => apiRequest(`/savings-goals${archived ? '?archived=1' : ''}`, { schema: envelope(z.array(savingsGoalSchema)), signal }).then((r) => r.data),
  })
}

export function useSavingsGoal(id: string) {
  return useQuery({
    queryKey: [...FINANCE, 'savings-goal', id],
    queryFn: ({ signal }) => apiRequest(`/savings-goals/${id}`, { schema: envelope(savingsGoalSchema), signal }).then((r) => r.data),
  })
}

/** Every money write can change totals, budgets and Today, so it refreshes all money queries and Today. */
function useFinanceMutation<T, R>(fn: (arg: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: FINANCE })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export type RecordInput = { category_id: string; amount: string; local_date: string; note: string | null }

export function useSaveRecord(kind: RecordKind) {
  return useFinanceMutation(({ id, version, input }: { id?: string; version?: number; input: RecordInput }) =>
    id
      ? apiRequest(`/${kind}/${id}`, { method: 'PATCH', body: { ...input, version }, schema: envelope(moneyRecordSchema) })
      : apiRequest(`/${kind}`, { method: 'POST', body: input, schema: envelope(moneyRecordSchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteRecord(kind: RecordKind) {
  return useFinanceMutation((id: string) => apiRequest(`/${kind}/${id}`, { method: 'DELETE' }))
}

export function useSaveCategory() {
  return useFinanceMutation(({ id, version, kind, name }: { id?: string; version?: number; kind: CategoryKind; name: string }) =>
    id
      ? apiRequest(`/finance-categories/${id}`, { method: 'PATCH', body: { name, version }, schema: envelope(categorySchema) })
      : apiRequest('/finance-categories', { method: 'POST', body: { kind, name }, schema: envelope(categorySchema), idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteCategory() {
  return useFinanceMutation(({ id, replacementId }: { id: string; replacementId: string | null }) =>
    apiRequest(`/finance-categories/${id}`, { method: 'DELETE', body: { replacement_id: replacementId }, schema: envelope(z.object({ moved: z.number().int() })) }),
  )
}

export function useSetBudget() {
  return useFinanceMutation((input: { category_id: string | null; amount: string; version?: number }) =>
    apiRequest('/budgets', { method: 'PUT', body: input, schema: envelope(budgetSchema) }),
  )
}

export function useRemoveBudget() {
  return useFinanceMutation((id: string) => apiRequest(`/budgets/${id}`, { method: 'DELETE' }))
}

export function useSaveGoal() {
  return useFinanceMutation(({ id, version, input }: { id?: string; version?: number; input: { name: string; target_amount: string; target_date: string | null } }) =>
    id
      ? apiRequest(`/savings-goals/${id}`, { method: 'PATCH', body: { ...input, version } })
      : apiRequest('/savings-goals', { method: 'POST', body: input, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useGoalAction() {
  return useFinanceMutation(({ id, action }: { id: string; action: 'archive' | 'restore' | 'delete' }) =>
    action === 'delete' ? apiRequest(`/savings-goals/${id}`, { method: 'DELETE' }) : apiRequest(`/savings-goals/${id}/${action}`, { method: 'POST' }),
  )
}

export function useContribute() {
  return useFinanceMutation(({ goalId, input }: { goalId: string; input: { amount: string; local_date: string; note: string | null } }) =>
    apiRequest(`/savings-goals/${goalId}/contributions`, { method: 'POST', body: input, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useDeleteContribution() {
  return useFinanceMutation((id: string) => apiRequest(`/savings-contributions/${id}`, { method: 'DELETE' }))
}

export function useEraseFinance() {
  return useFinanceMutation((input: { current_password: string; code?: string }) => apiRequest('/finance/erase', { method: 'POST', body: input }))
}
