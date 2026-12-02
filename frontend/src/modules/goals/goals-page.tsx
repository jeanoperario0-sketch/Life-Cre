import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { PlanTabs } from '@/components/shared/plan-tabs'
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { cn } from '@/lib/utils'
import { GOAL_STATUSES, useGoals, type GoalStatus } from './api'
import { GoalDialog, GoalProgress } from './goal-parts'
import { STATUS_WORDS, formatTargetDate } from './format'

/** Goals (FR-GOAL-001..004, US-060..062). One status at a time; active first. */
export function GoalsPage() {
  const me = useMember()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status: GoalStatus = (GOAL_STATUSES as readonly string[]).includes(params.get('status') ?? '') ? (params.get('status') as GoalStatus) : 'active'
  const list = useGoals(status)
  const [creating, setCreating] = useState(false)

  return (
    <>
      <PlanTabs />
      <PageHeader
        title="Goals"
        description="What you're working towards, and the habits and tasks that get you there."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New goal
          </Button>
        }
      />
      <div role="radiogroup" aria-label="Show goals" className="mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-muted p-1">
        {GOAL_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={status === s}
            onClick={() => setParams(s === 'active' ? {} : { status: s })}
            className={cn('min-h-8 rounded-lg px-3 text-sm font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50', status === s && 'bg-card text-foreground shadow-raised')}
          >
            {STATUS_WORDS[s]}
          </button>
        ))}
      </div>
      {list.isPending ? (
        <LoadingState label="Loading goals" rows={3} />
      ) : list.error ? (
        <ErrorState title="Goals didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        status === 'active' ? (
          <EmptyState
            title="No goals yet"
            description="Pick one thing you'd like to reach. Small steps count."
            action={<Button onClick={() => setCreating(true)}>New goal</Button>}
          />
        ) : (
          <p className="text-muted-foreground">No {STATUS_WORDS[status].toLowerCase()} goals.</p>
        )
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.map((g) => (
            <li key={g.id} className="relative rounded-xl border bg-card p-4 shadow-raised focus-within:ring-3 focus-within:ring-ring/50">
              <h2 className="font-heading text-xl font-bold break-words">
                <Link to={`/plan/goals/${g.id}`} className="outline-none after:absolute after:inset-0 after:content-['']">
                  {g.title}
                </Link>
              </h2>
              <p className="mb-3 text-sm text-muted-foreground">
                {[g.life_area, g.target_date ? `by ${formatTargetDate(g.target_date, me.locale)}` : null].filter(Boolean).join(' · ') || 'No target date'}
              </p>
              <GoalProgress goal={g} locale={me.locale} />
            </li>
          ))}
        </ul>
      )}
      {creating ? <GoalDialog goal={null} onClose={() => setCreating(false)} onCreated={(g) => navigate(`/plan/goals/${g.id}`)} /> : null}
    </>
  )
}
