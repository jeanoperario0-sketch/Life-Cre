import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CalendarPlus, ChevronLeft, ChevronRight, ListPlus, Plus, Rows3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { PageHeader } from '@/components/shared/page-header'
import { PlanTabs } from '@/components/shared/plan-tabs'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate } from '@/lib/format'
import { addDays, todayIn } from '@/lib/zoned-time'
import { toast } from 'sonner'
import { useArchiveBlock, useDeleteBlock, usePlannerDay, useRoutineBlocks, useUndatedTasks, type Occurrence, type PlannerDay } from './api'
import { blockTimes, daysLabel } from './format'
import { BlockRow, EventRow, TaskRow } from './items'
import { BlockDialog, EventDialog, TaskDialog } from './planner-dialogs'

/** Daily planner (FR-PLAN-002, US-071; wireframe docs/ux/02-wireframes.md §3.1). Group order follows FR-PLAN-002. */
export type Editing = { kind: 'task'; id: string | null } | { kind: 'block'; id: string | null } | { kind: 'event'; occurrence: Occurrence | null } | null

const HABIT_WORDS: Record<PlannerDay['habits']['items'][number]['status'], string> = {
  done: 'Done',
  partial: 'Partly done',
  skipped: 'Skipped',
  pending: 'Not done yet',
  open: 'Not done yet',
  missed: 'Not done',
  upcoming: 'Planned',
}

export function PlannerDayPage() {
  const me = useMember()
  const today = todayIn(me.time_zone)
  const [params, setParams] = useSearchParams()
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today
  const day = usePlannerDay(date)
  const [editing, setEditing] = useState<Editing>(null)
  const [showArchived, setShowArchived] = useState(false)
  const go = (d: string) => setParams(d === today ? {} : { date: d })

  return (
    <>
      <PlanTabs />
      <PageHeader
        eyebrow={date === today ? 'Today' : date < today ? 'Past day' : 'Coming up'}
        title={formatLocalDate(date, me.locale)}
        actions={<AddMenu onPick={(kind) => setEditing(kind === 'event' ? { kind, occurrence: null } : { kind, id: null })} />}
      />
      <nav aria-label="Choose day" className="mb-6 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => go(addDays(date, -1))}>
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="outline" size="icon" aria-label="Next day" onClick={() => go(addDays(date, 1))}>
          <ChevronRight aria-hidden />
        </Button>
        <Button variant="outline" disabled={date === today} onClick={() => go(today)}>
          Today
        </Button>
        <label className="sr-only" htmlFor="planner-date">
          Go to date
        </label>
        <input
          id="planner-date"
          type="date"
          value={date}
          onChange={(e) => e.target.value && go(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Link to={`/plan/calendar?date=${date}`} className="ml-auto text-sm font-bold text-primary underline-offset-4 hover:underline">
          See the week
        </Link>
      </nav>
      {day.isPending ? (
        <LoadingState label="Loading your day" rows={4} />
      ) : day.error ? (
        <ErrorState title="Your day didn't load" error={day.error} onRetry={() => void day.refetch()} />
      ) : (
        <DayGroups day={day.data} locale={me.locale} timeZone={me.time_zone} onEdit={setEditing} />
      )}
      {date === today ? <Undated locale={me.locale} onEdit={setEditing} /> : null}
      <div className="mt-10">
        <Button variant="outline" aria-expanded={showArchived} aria-controls="archived-blocks" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived routine blocks' : 'Show archived routine blocks'}
        </Button>
        {showArchived ? <ArchivedBlocks locale={me.locale} /> : null}
      </div>
      {editing?.kind === 'task' ? <TaskDialog taskId={editing.id} defaultDate={date} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === 'block' ? <BlockDialog blockId={editing.id} me={me} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === 'event' ? <EventDialog occurrence={editing.occurrence} defaultDate={date} me={me} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

export function AddMenu({ onPick }: { onPick: (kind: 'task' | 'event' | 'block') => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <Plus aria-hidden /> Add
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onPick('task')}>
          <ListPlus aria-hidden /> Task
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPick('event')}>
          <CalendarPlus aria-hidden /> Event
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPick('block')}>
          <Rows3 aria-hidden /> Routine block
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Group({ id, title, count, action, children }: { id: string; title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold">
          {title}
          {count !== undefined ? <span className="tabular ml-2 text-base font-normal text-muted-foreground">{count}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function DayGroups({ day, locale, timeZone, onEdit }: { day: PlannerDay; locale: string; timeZone: string; onEdit: (e: Editing) => void }) {
  const habits = day.habits.items
  const empty = !day.overdue.length && !day.tasks.length && !day.blocks.length && !habits.length && !day.events.length
  if (empty) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
        <p className="mb-3 font-bold">Nothing planned.</p>
        <Button variant="outline" onClick={() => onEdit({ kind: 'task', id: null })}>
          <Plus aria-hidden /> Add task
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-7">
      {day.is_today && day.overdue.length ? (
        <Group id="group-overdue" title="Overdue" count={day.overdue.length}>
          <ul className="space-y-2">
            {day.overdue.map((t) => (
              <li key={t.id}>
                <TaskRow task={t} locale={locale} showDue onOpen={() => onEdit({ kind: 'task', id: t.id })} />
              </li>
            ))}
          </ul>
        </Group>
      ) : null}
      <Group
        id="group-tasks"
        title="Tasks"
        count={day.tasks.length}
        action={
          <Button variant="ghost" size="sm" onClick={() => onEdit({ kind: 'task', id: null })}>
            <Plus aria-hidden /> Add task
          </Button>
        }
      >
        {day.tasks.length ? (
          <ul className="space-y-2">
            {day.tasks.map((t) => (
              <li key={t.id}>
                <TaskRow task={t} locale={locale} onOpen={() => onEdit({ kind: 'task', id: t.id })} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No tasks due.</p>
        )}
      </Group>
      {day.blocks.length ? (
        <Group id="group-routine" title="Routine">
          <ul className="space-y-1.5">
            {day.blocks.map((b) => (
              <li key={`${b.id}-${b.continues_from_previous_day ? 'carried' : 'today'}`}>
                <BlockRow block={b} locale={locale} onOpen={() => onEdit({ kind: 'block', id: b.id })} />
              </li>
            ))}
          </ul>
        </Group>
      ) : null}
      {habits.length ? (
        <Group
          id="group-habits"
          title="Habits due"
          count={day.habits.due_count}
          action={
            <Link to="/habits" className="text-sm font-bold text-primary underline-offset-4 hover:underline">
              Open habits
            </Link>
          }
        >
          <ul className="flex flex-wrap gap-2">
            {habits.map((h) => (
              <li key={h.id} className="rounded-full border px-3 py-1 text-sm">
                <span className="font-bold">{h.name}</span>
                <span className="text-muted-foreground"> · {HABIT_WORDS[h.status]}</span>
              </li>
            ))}
          </ul>
        </Group>
      ) : null}
      {day.events.length ? (
        <Group id="group-events" title="Events">
          <ul className="space-y-1.5">
            {day.events.map((e) => (
              <li key={`${e.event_id}-${e.occurrence_date}`}>
                <EventRow event={e} timeZone={timeZone} locale={locale} onOpen={() => onEdit({ kind: 'event', occurrence: e })} />
              </li>
            ))}
          </ul>
        </Group>
      ) : null}
    </div>
  )
}

function Undated({ locale, onEdit }: { locale: string; onEdit: (e: Editing) => void }) {
  const list = useUndatedTasks()
  // Phase 13: a failed load used to render nothing, which read as "no undated tasks".
  if (list.error) {
    return (
      <div className="mt-8">
        <ErrorState title="Tasks without a date didn't load" error={list.error} onRetry={() => void list.refetch()} />
      </div>
    )
  }
  if (!list.data?.length) return null
  return (
    <div className="mt-8">
      <Group id="group-undated" title="No date" count={list.data.length}>
        <ul className="space-y-2">
          {list.data.map((t) => (
            <li key={t.id}>
              <TaskRow task={t} locale={locale} onOpen={() => onEdit({ kind: 'task', id: t.id })} />
            </li>
          ))}
        </ul>
      </Group>
    </div>
  )
}

/** Archived blocks keep their settings; restoring brings back the block and its reminder (FR-PLAN-003). */
function ArchivedBlocks({ locale }: { locale: string }) {
  const list = useRoutineBlocks(true)
  const archive = useArchiveBlock()
  const remove = useDeleteBlock()
  return (
    <section id="archived-blocks" aria-labelledby="archived-blocks-title" className="mt-4 space-y-3">
      <h2 id="archived-blocks-title" className="text-lg font-semibold">
        Archived routine blocks
      </h2>
      {list.isPending ? (
        <LoadingState label="Loading archived routine blocks" rows={2} />
      ) : list.error ? (
        <ErrorState title="Archived routine blocks didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <p className="text-muted-foreground">Nothing archived. Archive a block to take it off your days without losing its settings.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {list.data.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold break-words">{b.name}</span>
                <span className="text-sm text-muted-foreground">
                  <span className="tabular">{blockTimes(b, locale)}</span> · {daysLabel(b.weekdays, locale)}
                  {b.reminder ? ' · Reminder paused' : ''}
                </span>
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={archive.isPending}
                onClick={() =>
                  archive.mutate({ id: b.id, archived: false }, { onSuccess: () => toast('Routine block restored'), onError: (e) => toast.error(errorMessage(e)) })
                }
              >
                Restore
              </Button>
              <ConfirmDelete
                what="routine block"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(b.id, { onSuccess: () => toast('Routine block deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
