import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowDown, ArrowLeft, ArrowUp, Check, Pencil, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { PageHeader } from '@/components/shared/page-header'
import { PlanTabs } from '@/components/shared/plan-tabs'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api-client'
import { useHabits } from '@/modules/habits/api'
import { useUndatedTasks, useUpcomingTasks } from '@/modules/planner/api'
import {
  useAddMilestone,
  useCheckMilestone,
  useDeleteGoal,
  useDeleteMilestone,
  useGoal,
  useGoalStatus,
  useLinkGoal,
  useReorderMilestones,
  useUnlinkGoal,
  useUpdateGoal,
  type Goal,
  type GoalStatus,
} from './api'
import { GoalDialog, GoalProgress } from './goal-parts'
import { STATUS_WORDS, formatTargetDate } from './format'

const fail = (e: unknown) => toast.error(errorMessage(e))

/** One goal: progress, milestones, linked habits and tasks, status (US-060..062). */
export function GoalPage() {
  const { id = '' } = useParams()
  const me = useMember()
  const goal = useGoal(id)
  const [editing, setEditing] = useState(false)

  return (
    <>
      <PlanTabs />
      <Link to="/plan/goals" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-primary underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" /> All goals
      </Link>
      {goal.isPending ? (
        <LoadingState label="Loading goal" rows={4} />
      ) : goal.error ? (
        <ErrorState title={goal.error instanceof ApiError && goal.error.status === 404 ? 'Goal not found' : "The goal didn't load"} error={goal.error} onRetry={() => void goal.refetch()} />
      ) : (
        <>
          <PageHeader
            eyebrow={[STATUS_WORDS[goal.data.status], goal.data.life_area, goal.data.target_date ? `by ${formatTargetDate(goal.data.target_date, me.locale)}` : null].filter(Boolean).join(' · ')}
            title={goal.data.title}
            description={goal.data.description ?? undefined}
            actions={
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden /> Edit
              </Button>
            }
          />
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="space-y-8">
              <section aria-labelledby="goal-progress" className="space-y-3">
                <h2 id="goal-progress" className="text-lg font-semibold">
                  Progress
                </h2>
                <GoalProgress goal={goal.data} locale={me.locale} size="lg" />
                {goal.data.progress_method === 'numeric' ? <NumberProgress goal={goal.data} /> : null}
              </section>
              {goal.data.progress_method === 'milestones' ? <Milestones goal={goal.data} /> : null}
              <Links goal={goal.data} locale={me.locale} />
            </div>
            <StatusPanel goal={goal.data} />
          </div>
          {editing ? <GoalDialog goal={goal.data} onClose={() => setEditing(false)} /> : null}
        </>
      )}
    </>
  )
}

function NumberProgress({ goal }: { goal: Goal }) {
  const update = useUpdateGoal()
  const [value, setValue] = useState(String(goal.current_value ?? 0))
  const [error, setError] = useState<string | null>(null)
  const save = () => {
    const n = Number(value)
    if (value.trim() === '' || !(n >= 0)) return setError('Use 0 or more.')
    setError(null)
    update.mutate(
      {
        id: goal.id,
        version: goal.version,
        title: goal.title,
        description: goal.description,
        life_area: goal.life_area,
        target_date: goal.target_date,
        target_value: goal.target_value,
        unit: goal.unit,
        current_value: n,
      },
      { onSuccess: () => toast('Progress saved'), onError: (e) => setError(e instanceof ApiError && e.fields?.current_value ? e.fields.current_value[0] : errorMessage(e)) },
    )
  }
  return (
    <form
      noValidate
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="goal-current" className="font-bold">
          {goal.unit ? `${goal.unit} so far` : 'So far'}
        </Label>
        <Input id="goal-current" type="number" inputMode="decimal" min={0} step="any" className="w-32" value={value} aria-invalid={error ? true : undefined} onChange={(e) => setValue(e.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={update.isPending}>
        Update progress
      </Button>
      {error ? (
        <p role="alert" className="w-full text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}

function Milestones({ goal }: { goal: Goal }) {
  const add = useAddMilestone()
  const check = useCheckMilestone()
  const remove = useDeleteMilestone()
  const reorder = useReorderMilestones()
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const items = goal.milestones ?? []
  const move = (index: number, by: -1 | 1) => {
    const ids = items.map((m) => m.id)
    ;[ids[index], ids[index + by]] = [ids[index + by], ids[index]]
    reorder.mutate({ goalId: goal.id, ids }, { onError: fail })
  }
  const busy = check.isPending || remove.isPending || reorder.isPending

  return (
    <section aria-labelledby="goal-milestones" className="space-y-3">
      <h2 id="goal-milestones" className="text-lg font-semibold">
        Milestones
      </h2>
      {items.length ? (
        <ol className="divide-y rounded-xl border">
          {items.map((m, i) => {
            const done = m.completed_at !== null
            return (
              <li key={m.id} className="flex items-center gap-3 p-2.5">
                <button
                  type="button"
                  aria-pressed={done}
                  aria-label={`${m.title}, done`}
                  disabled={busy}
                  onClick={() => check.mutate({ id: m.id, done: !done }, { onError: fail })}
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-full border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    done ? 'border-lagoon bg-lagoon text-card' : 'border-input text-transparent hover:border-lagoon',
                  )}
                >
                  <Check aria-hidden className="size-4" strokeWidth={3} />
                </button>
                <span className={cn('min-w-0 flex-1 break-words', done && 'text-muted-foreground line-through')}>{m.title}</span>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${m.title} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${m.title} down`} disabled={busy || i === items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${m.title}`} disabled={busy} onClick={() => remove.mutate(m.id, { onError: fail })}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="text-muted-foreground">Break the goal into a few steps you can check off.</p>
      )}
      <form
        noValidate
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim()) return setError('Give the milestone a title.')
          setError(null)
          add.mutate({ goalId: goal.id, title: title.trim() }, { onSuccess: () => setTitle(''), onError: (e) => setError(errorMessage(e)) })
        }}
      >
        <div className="grid min-w-48 flex-1 gap-1.5">
          <Label htmlFor="new-milestone" className="font-bold">
            New milestone
          </Label>
          <Input id="new-milestone" value={title} maxLength={120} aria-invalid={error ? true : undefined} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" disabled={add.isPending || items.length >= 50}>
          Add milestone
        </Button>
        {error ? (
          <p role="alert" className="w-full text-sm font-bold text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  )
}

function Links({ goal, locale }: { goal: Goal; locale: string }) {
  const link = useLinkGoal()
  const unlink = useUnlinkGoal()
  const habits = useHabits()
  const upcoming = useUpcomingTasks()
  const undated = useUndatedTasks()
  const linked = goal.links ?? { habits: [], tasks: [] }
  const habitChoices = (habits.data ?? []).filter((h) => !linked.habits.some((l) => l.id === h.id))
  const taskChoices = [...(upcoming.data ?? []), ...(undated.data ?? [])].filter((t) => !linked.tasks.some((l) => l.id === t.id))
  const [habitId, setHabitId] = useState('')
  const [taskId, setTaskId] = useState('')

  return (
    <section aria-labelledby="goal-links" className="space-y-4">
      <div>
        <h2 id="goal-links" className="text-lg font-semibold">
          Habits and tasks for this goal
        </h2>
        <p className="text-sm text-muted-foreground">Linking doesn't change the goal's progress. It keeps related things together.</p>
      </div>
      {linked.habits.length || linked.tasks.length ? (
        <ul className="divide-y rounded-xl border">
          {linked.habits.map((h) => (
            <li key={h.link_id} className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <Link to="/habits" className="font-bold hover:underline">
                  {h.name}
                </Link>
                <span className="block text-sm text-muted-foreground">
                  Habit{h.archived ? ' (archived)' : ''}
                  {h.rate_30 !== null ? ` · ${h.rate_30}% of planned days in the last 30` : ''}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Unlink ${h.name}`} disabled={unlink.isPending} onClick={() => unlink.mutate(h.link_id, { onError: fail })}>
                <Unlink aria-hidden />
              </Button>
            </li>
          ))}
          {linked.tasks.map((t) => (
            <li key={t.link_id} className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className={cn('font-bold', t.status === 'done' && 'text-muted-foreground line-through')}>{t.title}</span>
                <span className="block text-sm text-muted-foreground">
                  Task · {t.status === 'done' ? 'Done' : t.due_date ? `due ${formatLocalDate(t.due_date, locale, 'short')}` : 'No date'}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Unlink ${t.title}`} disabled={unlink.isPending} onClick={() => unlink.mutate(t.link_id, { onError: fail })}>
                <Unlink aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <LinkPicker
          id="link-habit"
          label="Link a habit"
          value={habitId}
          onChange={setHabitId}
          options={habitChoices.map((h) => [h.id, h.name])}
          busy={link.isPending}
          onLink={() => link.mutate({ goalId: goal.id, habit_id: habitId }, { onSuccess: () => setHabitId(''), onError: fail })}
        />
        <LinkPicker
          id="link-task"
          label="Link a task"
          value={taskId}
          onChange={setTaskId}
          options={taskChoices.map((t) => [t.id, t.title])}
          busy={link.isPending}
          onLink={() => link.mutate({ goalId: goal.id, task_id: taskId }, { onSuccess: () => setTaskId(''), onError: fail })}
        />
      </div>
    </section>
  )
}

function LinkPicker({
  id,
  label,
  value,
  onChange,
  options,
  busy,
  onLink,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  options: [string, string][]
  busy: boolean
  onLink: () => void
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="font-bold">
        {label}
      </Label>
      <div className="flex gap-2">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">{options.length ? 'Choose…' : 'Nothing to link'}</option>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
        <Button variant="outline" disabled={!value || busy} onClick={onLink}>
          Link
        </Button>
      </div>
    </div>
  )
}

const STATUS_ACTIONS: Record<GoalStatus, [GoalStatus, string, string][]> = {
  active: [
    ['completed', 'Mark as completed', 'Goal completed. Well done.'],
    ['abandoned', 'Set aside', 'Goal set aside. You can pick it up again any time.'],
    ['archived', 'Archive', 'Goal archived'],
  ],
  completed: [['active', 'Make active again', 'Goal is active again']],
  abandoned: [['active', 'Make active again', 'Goal is active again']],
  archived: [['active', 'Make active again', 'Goal is active again']],
}

function StatusPanel({ goal }: { goal: Goal }) {
  const setStatus = useGoalStatus()
  const remove = useDeleteGoal()
  const navigate = useNavigate()
  return (
    <aside aria-labelledby="goal-status" className="h-fit space-y-3 rounded-xl border p-4">
      <h2 id="goal-status" className="font-semibold">
        Status: {STATUS_WORDS[goal.status]}
      </h2>
      <div className="grid gap-2">
        {STATUS_ACTIONS[goal.status].map(([next, label, message]) => (
          <Button key={next} variant={next === 'completed' ? 'default' : 'outline'} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: goal.id, status: next }, { onSuccess: () => toast(message), onError: fail })}>
            {label}
          </Button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 border-t pt-3">
        <span className="text-sm text-muted-foreground">Linked habits and tasks stay when a goal is deleted.</span>
        <ConfirmDelete
          what="goal"
          disabled={remove.isPending}
          onConfirm={() => remove.mutate(goal.id, { onSuccess: () => (toast('Goal deleted'), navigate('/plan/goals')), onError: fail })}
        />
      </div>
    </aside>
  )
}
