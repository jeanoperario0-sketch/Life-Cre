import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { PlanTabs } from '@/components/shared/plan-tabs'
import { ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatTime, formatWallTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { addDays, todayIn } from '@/lib/zoned-time'
import { useCalendar, type Occurrence } from './api'
import { groupByDay, monthGrid, shiftMonth, weekStart, type DayItems } from './format'
import { AddMenu, type Editing } from './day-page'
import { BlockDialog, EventDialog, TaskDialog } from './planner-dialogs'

/**
 * Week and month calendar (FR-PLAN-004; wireframe docs/ux/02-wireframes.md §3.2).
 * Week shows routine blocks, tasks and events; month shows tasks and events only, since blocks repeat every week.
 */
type View = 'week' | 'month'
const MONTH_CELL_LIMIT = 3

function dateParts(date: string, locale: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...opts }).format(new Date(Date.UTC(y, m - 1, d)))
}

export function CalendarPage() {
  const me = useMember()
  const today = todayIn(me.time_zone)
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'month' ? 'month' : 'week'
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today
  const range = view === 'week' ? { from: weekStart(anchor, me.week_start), to: addDays(weekStart(anchor, me.week_start), 6) } : monthGrid(anchor, me.week_start)
  const cal = useCalendar(range.from, range.to)
  const [editing, setEditing] = useState<Editing>(null)
  const set = (next: { view?: View; date?: string }) => setParams({ view: next.view ?? view, date: next.date ?? anchor })
  const step = (dir: 1 | -1) => set({ date: view === 'week' ? addDays(anchor, 7 * dir) : shiftMonth(anchor, dir) })

  const title =
    view === 'week'
      ? `${dateParts(range.from, me.locale, { day: 'numeric', month: 'short' })} – ${dateParts(range.to, me.locale, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : dateParts(anchor, me.locale, { month: 'long', year: 'numeric' })

  return (
    <>
      <PlanTabs />
      <PageHeader
        eyebrow="Calendar"
        title={title}
        actions={<AddMenu onPick={(kind) => setEditing(kind === 'event' ? { kind, occurrence: null } : { kind, id: null })} />}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label={view === 'week' ? 'Previous week' : 'Previous month'} onClick={() => step(-1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="outline" size="icon" aria-label={view === 'week' ? 'Next week' : 'Next month'} onClick={() => step(1)}>
          <ChevronRight aria-hidden />
        </Button>
        <Button variant="outline" onClick={() => set({ date: today })}>
          Today
        </Button>
        <div role="radiogroup" aria-label="View" className="ml-auto inline-flex gap-1 rounded-xl bg-muted p-1">
          {(['week', 'month'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => set({ view: v })}
              className={cn(
                'min-h-8 rounded-lg px-3 text-sm font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                view === v && 'bg-card text-foreground shadow-raised',
              )}
            >
              {v === 'week' ? 'Week' : 'Month'}
            </button>
          ))}
        </div>
      </div>
      {cal.isPending ? (
        <LoadingState label="Loading calendar" rows={4} />
      ) : cal.error ? (
        <ErrorState title="The calendar didn't load" error={cal.error} onRetry={() => void cal.refetch()} />
      ) : view === 'week' ? (
        <WeekGrid days={groupByDay(cal.data, me.time_zone)} today={today} locale={me.locale} timeZone={me.time_zone} onEdit={setEditing} />
      ) : (
        <MonthGrid days={groupByDay(cal.data, me.time_zone)} month={anchor.slice(0, 7)} today={today} locale={me.locale} timeZone={me.time_zone} onEdit={setEditing} />
      )}
      {editing?.kind === 'task' ? <TaskDialog taskId={editing.id} defaultDate={anchor} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === 'block' ? <BlockDialog blockId={editing.id} me={me} onClose={() => setEditing(null)} /> : null}
      {editing?.kind === 'event' ? <EventDialog occurrence={editing.occurrence} defaultDate={anchor} me={me} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function eventTime(o: Occurrence, timeZone: string, locale: string): string | null {
  return o.is_all_day || !o.starts_at ? null : formatTime(o.starts_at, timeZone, locale)
}

function Chip({ kind, time, label, done, onClick }: { kind: 'block' | 'event' | 'task'; time: string | null; label: string; done?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'block w-full rounded-md px-1.5 py-1 text-left text-sm leading-snug outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        kind === 'block' && 'border-l-[3px] border-lagoon bg-[color-mix(in_oklch,var(--card),var(--lagoon)_7%)] hover:bg-[color-mix(in_oklch,var(--card),var(--lagoon)_13%)]',
        kind === 'event' && 'border-l-[3px] border-plum bg-[color-mix(in_oklch,var(--card),var(--plum)_7%)] hover:bg-[color-mix(in_oklch,var(--card),var(--plum)_13%)]',
        kind === 'task' && 'hover:bg-muted',
      )}
    >
      <span className="sr-only">{kind === 'block' ? 'Routine: ' : kind === 'event' ? 'Event: ' : done ? 'Task, done: ' : 'Task: '}</span>
      {kind === 'task' ? (
        <span aria-hidden className={cn('mr-1 inline-block size-2 rounded-full border-2 border-lagoon align-middle', done && 'bg-lagoon')} />
      ) : null}
      {time ? <span className="tabular mr-1 text-muted-foreground">{time}</span> : null}
      <span className={cn('break-words', done && 'text-muted-foreground line-through')}>{label}</span>
    </button>
  )
}

function DayChips({ items, locale, timeZone, onEdit, limit }: { items: DayItems; locale: string; timeZone: string; onEdit: (e: Editing) => void; limit?: number }) {
  const all = [
    ...items.blocks.map((b) => ({ key: `b${b.id}`, node: <Chip kind="block" time={formatWallTime(b.start_time, locale)} label={b.name} onClick={() => onEdit({ kind: 'block', id: b.id })} /> })),
    ...items.events.map((e) => ({ key: `e${e.event_id}${e.occurrence_date}`, node: <Chip kind="event" time={eventTime(e, timeZone, locale)} label={e.title} onClick={() => onEdit({ kind: 'event', occurrence: e })} /> })),
    ...items.tasks.map((t) => ({ key: `t${t.id}`, node: <Chip kind="task" time={t.due_time ? formatWallTime(t.due_time, locale) : null} label={t.title} done={t.status === 'done'} onClick={() => onEdit({ kind: 'task', id: t.id })} /> })),
  ]
  const shown = limit === undefined ? all : all.slice(0, limit)
  return (
    <>
      <ul className="space-y-1">
        {shown.map((i) => (
          <li key={i.key}>{i.node}</li>
        ))}
      </ul>
      {all.length > shown.length ? <MoreCount n={all.length - shown.length} /> : null}
    </>
  )
}

function MoreCount({ n }: { n: number }) {
  return <p className="tabular px-1.5 text-sm font-bold text-muted-foreground">+{n} more</p>
}

function WeekGrid({ days, today, locale, timeZone, onEdit }: { days: Map<string, DayItems>; today: string; locale: string; timeZone: string; onEdit: (e: Editing) => void }) {
  return (
    <ol className="grid gap-3 md:grid-cols-7 md:gap-0 md:divide-x md:rounded-xl md:border">
      {[...days.entries()].map(([date, items]) => {
        const empty = !items.blocks.length && !items.tasks.length && !items.events.length
        return (
          <li key={date} aria-labelledby={`day-${date}`} className={cn('min-w-0 rounded-xl border p-2 md:min-h-64 md:rounded-none md:border-0', date === today && 'bg-sun/10')}>
            <h2 id={`day-${date}`} className="mb-2">
              <Link to={`/plan/day?date=${date}`} className="flex items-baseline gap-1.5 rounded-md px-1 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="text-sm text-muted-foreground">{dateParts(date, locale, { weekday: 'short' })}</span>
                <span className={cn('tabular text-lg font-bold', date === today && 'rounded-full bg-foreground px-2 text-background')}>{dateParts(date, locale, { day: 'numeric' })}</span>
                {date === today ? <span className="sr-only">(today)</span> : null}
              </Link>
            </h2>
            {empty ? <p className="px-1.5 text-sm text-muted-foreground md:sr-only">Nothing planned</p> : <DayChips items={items} locale={locale} timeZone={timeZone} onEdit={onEdit} />}
          </li>
        )
      })}
    </ol>
  )
}

function MonthGrid({
  days,
  month,
  today,
  locale,
  timeZone,
  onEdit,
}: {
  days: Map<string, DayItems>
  month: string
  today: string
  locale: string
  timeZone: string
  onEdit: (e: Editing) => void
}) {
  const dates = [...days.keys()]
  return (
    <div className="overflow-hidden rounded-xl border">
      <div aria-hidden className="grid grid-cols-7 border-b bg-muted text-center text-sm font-bold text-muted-foreground">
        {dates.slice(0, 7).map((d) => (
          <span key={d} className="py-1.5">
            {dateParts(d, locale, { weekday: 'short' })}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7">
        {dates.map((date) => {
          const items = { ...days.get(date)!, blocks: [] }
          const count = items.tasks.length + items.events.length
          const inMonth = date.startsWith(month)
          return (
            <li key={date} className={cn('min-h-20 min-w-0 border-r border-b p-1 sm:min-h-28 [&:nth-child(7n)]:border-r-0', !inMonth && 'bg-muted/40', date === today && 'bg-sun/10')}>
              <Link
                to={`/plan/day?date=${date}`}
                aria-label={`${dateParts(date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}${count ? `, ${count} planned` : ''}${date === today ? ', today' : ''}`}
                className={cn(
                  'tabular inline-grid min-h-7 min-w-7 place-items-center rounded-full text-sm font-bold outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50',
                  !inMonth && 'text-muted-foreground',
                  date === today && 'bg-foreground text-background',
                )}
              >
                {dateParts(date, locale, { day: 'numeric' })}
              </Link>
              <div className="hidden sm:block">
                <DayChips items={items} locale={locale} timeZone={timeZone} onEdit={onEdit} limit={MONTH_CELL_LIMIT} />
              </div>
              {count ? (
                <p aria-hidden className="flex gap-0.5 px-1.5 pt-1 sm:hidden">
                  {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                    <span key={i} className="size-1.5 rounded-full bg-foreground/70" />
                  ))}
                </p>
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
