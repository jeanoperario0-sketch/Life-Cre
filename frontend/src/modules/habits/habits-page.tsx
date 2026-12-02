import { useState } from 'react'
import { Bell, Check, Minus, Plus, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/shared/page-header'
import { PlanTabs } from '@/components/shared/plan-tabs'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate, formatWallTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { todayIn } from '@/lib/zoned-time'
import type { Me } from '@/modules/auth/api'
import { useArchiveHabit, useDeleteHabit, useHabitDay, useHabits, useShowStreaks, type DayAction, type Habit } from './api'
import { HabitRibbon, RibbonLegend } from './habit-ribbon'
import { ManageHabitDialog, NewHabitDialog } from './habit-dialogs'
import { scheduleLabel, statsLine } from './format'
import { ConfirmDelete } from '@/components/shared/confirm-delete'

/**
 * Habits (FR-HAB-001..006, US-050..056). One list for today: tick or count, skip a day, and a seven-day ribbon.
 * Rules for streaks, rates and skips: docs/architecture/08-planning-rules.md §1.
 */
export function HabitsPage() {
  const me = useMember()
  const today = todayIn(me.time_zone)
  const list = useHabits()
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const due = list.data?.filter((h) => h.day.scheduled && h.day.status !== 'skipped' && !(h.week && h.week.done >= h.week.target && h.day.status === 'pending')) ?? []
  const done = due.filter((h) => h.day.status === 'done').length

  return (
    <>
      <PlanTabs />
      <PageHeader
        eyebrow={formatLocalDate(today, me.locale)}
        title="Habits"
        description="Small things you repeat. Tick them off, or skip a day when you need to."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New habit
          </Button>
        }
      />
      {list.isPending ? (
        <LoadingState label="Loading habits" rows={3} />
      ) : list.error ? (
        <ErrorState title="Habits didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          title="No habits yet"
          description="Start with one small thing you'd like to do most days."
          action={<Button onClick={() => setEditing('new')}>New habit</Button>}
        />
      ) : (
        <section aria-labelledby="habits-today" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="habits-today" className="text-lg font-semibold">
              Today
            </h2>
            <DayProgress done={done} due={due.length} />
          </div>
          <ul className="space-y-3">
            {list.data.map((h, i) => (
              <HabitCard key={h.id} habit={h} me={me} first={i === 0} onManage={() => setEditing(h)} />
            ))}
          </ul>
          <RibbonLegend />
        </section>
      )}
      <StreakSetting me={me} />
      <div className="mt-8">
        <Button variant="outline" aria-expanded={showArchived} aria-controls="archived-habits" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived habits' : 'Show archived habits'}
        </Button>
        {showArchived ? <ArchivedHabits /> : null}
      </div>
      {editing === 'new' ? <NewHabitDialog me={me} onClose={() => setEditing(null)} /> : null}
      {editing && editing !== 'new' ? (
        <ManageHabitDialog
          habit={list.data?.find((h) => h.id === editing.id) ?? editing}
          all={list.data ?? []}
          me={me}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  )
}

function DayProgress({ done, due }: { done: number; due: number }) {
  const percent = due ? Math.round((done / due) * 100) : 0
  return (
    <div
      role="progressbar"
      aria-label="Habits done today"
      aria-valuemin={0}
      aria-valuemax={due}
      aria-valuenow={done}
      aria-valuetext={`${done} of ${due} habits done`}
      className="flex min-w-48 flex-1 items-center gap-2 sm:max-w-xs"
    >
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-track">
        <span className="block h-full rounded-full bg-lagoon transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </span>
      <span className="tabular text-sm text-muted-foreground">
        {done} of {due} done
      </span>
    </div>
  )
}

function HabitCard({ habit, me, onManage }: { habit: Habit; me: Me; first: boolean; onManage: () => void }) {
  const day = useHabitDay()
  const date = habit.day.date
  const status = habit.day.status
  const act = (action: DayAction, message?: string) =>
    day.mutate({ id: habit.id, date, action }, { onSuccess: () => (message ? toast(message) : undefined), onError: (e) => toast.error(errorMessage(e)) })
  const canSkip = habit.schedule.type !== 'times_per_week' && habit.day.scheduled && status !== 'done' && status !== 'skipped'
  const headingId = `habit-${habit.id}`
  const stats = statsLine(habit)

  return (
    <li aria-labelledby={headingId} className={cn('rounded-xl border bg-card p-4 shadow-raised', status === 'skipped' && 'bg-card/70')}>
      <div className="flex items-start gap-3">
        {habit.completion_type === 'check' ? (
          <button
            type="button"
            aria-pressed={status === 'done'}
            aria-label={`${habit.name}, done today`}
            disabled={day.isPending}
            onClick={() => act(status === 'done' ? { kind: 'uncomplete' } : { kind: 'complete' })}
            className={cn(
              'grid size-11 shrink-0 place-items-center rounded-xl border-2 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none',
              status === 'done' ? 'border-lagoon bg-lagoon text-card' : 'border-input text-transparent hover:border-lagoon hover:text-lagoon/40',
            )}
          >
            <Check aria-hidden className="size-6" strokeWidth={3} />
          </button>
        ) : (
          <CountStepper habit={habit} busy={day.isPending} onSet={(count) => act(count === 0 ? { kind: 'uncomplete' } : { kind: 'complete', count })} />
        )}
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="font-bold break-words">
            {habit.name}
          </h3>
          <p className="text-sm text-muted-foreground">
            {scheduleLabel(habit, me.locale)}
            {habit.week ? ` · ${habit.week.done} of ${habit.week.target} this week` : ''}
            {!habit.day.scheduled && !habit.week ? ' · Off today' : ''}
          </p>
          {stats ? <p className="text-sm tabular-nums">{stats}</p> : null}
          {habit.reminder_times.length ? (
            <p className="tabular flex items-center gap-1 text-sm text-muted-foreground">
              <Bell aria-hidden className="size-3.5" />
              <span>Reminders at {habit.reminder_times.map((t) => formatWallTime(t, me.locale)).join(', ')}</span>
            </p>
          ) : null}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={`Manage ${habit.name}`} onClick={onManage}>
          <Settings2 aria-hidden />
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3 pl-14">
        <HabitRibbon days={habit.recent} locale={me.locale} name={habit.name} />
        {status === 'skipped' ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            Skipped today
            <Button variant="link" size="sm" className="h-auto p-0" disabled={day.isPending} onClick={() => act({ kind: 'unskip' })}>
              Undo skip
            </Button>
          </p>
        ) : canSkip ? (
          <Button variant="ghost" size="sm" disabled={day.isPending} onClick={() => act({ kind: 'skip' }, 'Skipped for today. Your streak is safe.')}>
            Skip today
          </Button>
        ) : null}
      </div>
    </li>
  )
}

function CountStepper({ habit, busy, onSet }: { habit: Habit; busy: boolean; onSet: (count: number) => void }) {
  const count = habit.day.count
  const target = habit.daily_target ?? 1
  return (
    <div role="group" aria-label={`${habit.name} count`} className="flex shrink-0 flex-col items-center gap-1">
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" aria-label={`One less ${habit.name}`} disabled={busy || count === 0} onClick={() => onSet(count - 1)}>
          <Minus aria-hidden />
        </Button>
        <Button variant={count >= target ? 'default' : 'outline'} size="icon-sm" aria-label={`One more ${habit.name}`} disabled={busy || count >= 99} onClick={() => onSet(count + 1)}>
          <Plus aria-hidden />
        </Button>
      </div>
      <span className="tabular text-sm font-bold" aria-live="polite">
        {count} of {target}
      </span>
    </div>
  )
}

function StreakSetting({ me }: { me: Me }) {
  const save = useShowStreaks()
  return (
    <div className="mt-6 flex items-start gap-3 rounded-xl border p-4">
      <Checkbox
        id="show-streaks"
        checked={me.show_streaks}
        disabled={save.isPending || me.version === undefined}
        onCheckedChange={(v) =>
          save.mutate(
            { show: v === true, version: me.version ?? 1 },
            { onSuccess: (res) => toast(res.data.show_streaks ? 'Streaks shown' : 'Streaks hidden'), onError: (e) => toast.error(errorMessage(e)) },
          )
        }
      />
      <div className="grid gap-1">
        <Label htmlFor="show-streaks">Show streak numbers</Label>
        <p className="text-sm text-muted-foreground">Turn this off if counting days in a row feels like pressure. How often you did each habit still shows.</p>
      </div>
    </div>
  )
}

function ArchivedHabits() {
  const me = useMember()
  const list = useHabits(true)
  const archive = useArchiveHabit()
  const remove = useDeleteHabit()
  return (
    <section id="archived-habits" aria-labelledby="archived-title" className="mt-4 space-y-3">
      <h2 id="archived-title" className="text-lg font-semibold">
        Archived habits
      </h2>
      {list.isPending ? (
        <LoadingState label="Loading archived habits" rows={2} />
      ) : list.error ? (
        <ErrorState title="Archived habits didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <p className="text-muted-foreground">Nothing archived. Archived habits keep their history and stop showing on Today.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {list.data.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{h.name}</span>
                <span className="text-sm text-muted-foreground">{statsLine(h) || scheduleLabel(h, me.locale)}</span>
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={archive.isPending}
                onClick={() => archive.mutate({ id: h.id, archived: false }, { onSuccess: () => toast('Habit restored'), onError: (e) => toast.error(errorMessage(e)) })}
              >
                Restore
              </Button>
              <ConfirmDelete
                what="habit"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(h.id, { onSuccess: () => toast('Habit and its history deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
