import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { apiRequest, envelope, newIdempotencyKey } from '@/services/api-client'

/**
 * Contract: docs/api/openapi.yaml → Goal (FR-GOAL-001..004, US-060..062).
 * Progress is computed by the server (docs/architecture/08-planning-rules.md §3): whole percent, rounded down, capped at 100.
 */
export const GOAL_STATUSES = ['active', 'completed', 'abandoned', 'archived'] as const
export type GoalStatus = (typeof GOAL_STATUSES)[number]

const milestoneSchema = z.object({ id: z.uuid(), title: z.string(), position: z.number().int().min(0), completed_at: z.iso.datetime().nullable(), version: z.number().int() })
export type Milestone = z.infer<typeof milestoneSchema>

export const goalSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  life_area: z.string().nullable(),
  target_date: z.iso.date().nullable(),
  progress_method: z.enum(['milestones', 'numeric']),
  target_value: z.number().nullable(),
  current_value: z.number().nullable(),
  unit: z.string().nullable(),
  status: z.enum(GOAL_STATUSES),
  completed_at: z.iso.datetime().nullable(),
  version: z.number().int(),
  progress: z.object({ percent: z.number().int().min(0).max(100).nullable(), milestones_done: z.number().int(), milestones_total: z.number().int() }),
  milestones: z.array(milestoneSchema).nullable(),
  links: z
    .object({
      habits: z.array(z.object({ link_id: z.uuid(), id: z.uuid(), name: z.string(), archived: z.boolean(), rate_30: z.number().int().nullable() })),
      tasks: z.array(z.object({ link_id: z.uuid(), id: z.uuid(), title: z.string(), status: z.enum(['open', 'done']), due_date: z.iso.date().nullable() })),
    })
    .nullable(),
})
export type Goal = z.infer<typeof goalSchema>
export const goalList = envelope(z.array(goalSchema))
export const goalResponse = envelope(goalSchema)

export interface GoalInput {
  title: string
  description: string | null
  life_area: string | null
  target_date: string | null
  target_value?: number | null
  current_value?: number | null
  unit?: string | null
}

export function useGoals(status: GoalStatus) {
  return useQuery({
    queryKey: ['goals', 'list', status],
    queryFn: ({ signal }) => apiRequest(`/goals?status=${status}`, { schema: goalList, signal }).then((r) => r.data),
  })
}

export function useGoal(id: string) {
  return useQuery({
    queryKey: ['goals', 'one', id],
    queryFn: ({ signal }) => apiRequest(`/goals/${id}`, { schema: goalResponse, signal }).then((r) => r.data),
  })
}

/** Every goal write answers with the whole goal; the detail cache takes it, lists refetch. Linked tasks change the planner too. */
function useGoalMutation<T>(fn: (arg: T) => Promise<z.infer<typeof goalResponse> | void>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (res) => {
      if (res) qc.setQueryData(['goals', 'one', res.data.id], res.data)
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['goals'] }), qc.invalidateQueries({ queryKey: ['planner'] })]),
  })
}

export function useCreateGoal() {
  return useGoalMutation((input: GoalInput & { progress_method: 'milestones' | 'numeric'; milestones?: string[] }) =>
    apiRequest('/goals', { method: 'POST', body: input, schema: goalResponse, idempotencyKey: newIdempotencyKey() }),
  )
}

export function useUpdateGoal() {
  return useGoalMutation(({ id, ...body }: GoalInput & { id: string; version: number }) => apiRequest(`/goals/${id}`, { method: 'PATCH', body, schema: goalResponse }))
}

export function useGoalStatus() {
  return useGoalMutation(({ id, status }: { id: string; status: GoalStatus }) => apiRequest(`/goals/${id}/status`, { method: 'PUT', body: { status }, schema: goalResponse }))
}

export function useDeleteGoal() {
  return useGoalMutation((id: string) => apiRequest(`/goals/${id}`, { method: 'DELETE' }))
}

export function useAddMilestone() {
  return useGoalMutation(({ goalId, title }: { goalId: string; title: string }) =>
    apiRequest(`/goals/${goalId}/milestones`, { method: 'POST', body: { title }, schema: goalResponse }),
  )
}

export function useCheckMilestone() {
  return useGoalMutation(({ id, done }: { id: string; done: boolean }) =>
    apiRequest(`/goal-milestones/${id}/done`, { method: done ? 'PUT' : 'DELETE', schema: goalResponse }),
  )
}

export function useDeleteMilestone() {
  return useGoalMutation((id: string) => apiRequest(`/goal-milestones/${id}`, { method: 'DELETE', schema: goalResponse }))
}

export function useReorderMilestones() {
  return useGoalMutation(({ goalId, ids }: { goalId: string; ids: string[] }) =>
    apiRequest(`/goals/${goalId}/milestone-order`, { method: 'PUT', body: { milestone_ids: ids }, schema: goalResponse }),
  )
}

/** US-061: link one of the member's own habits or tasks. */
export function useLinkGoal() {
  return useGoalMutation(({ goalId, habit_id, task_id }: { goalId: string; habit_id?: string; task_id?: string }) =>
    apiRequest(`/goals/${goalId}/links`, { method: 'POST', body: habit_id ? { habit_id } : { task_id }, schema: goalResponse }),
  )
}

export function useUnlinkGoal() {
  return useGoalMutation((linkId: string) => apiRequest(`/goal-links/${linkId}`, { method: 'DELETE', schema: goalResponse }))
}
