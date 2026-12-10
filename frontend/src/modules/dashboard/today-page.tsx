import { Link } from 'react-router'
import { Check, Circle, CircleDashed, Droplets, NotebookPen, Plus, Smile, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate, formatMoney, formatTime, formatVolume, formatWallTime, greetingFor, hourIn, MOOD_LABELS } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useTodaySummary, type TodayHabit, type TodaySummary } from './api'
import type { Me } from '@/modules/auth/api'
import { useHabitDay } from '@/modules/habits/api'
import { BackupReminder } from '@/modules/settings/backup-reminder'

/**
 * Today (FR-CORE-012), R1 layout without the day dial (UX-D1).
 * Summaries from GET /api/v1/dashboard/today. Habits can be ticked off here (Phase 08); other areas
 * link to their own pages instead of showing controls that do nothing.
 */
export function TodayPage() {
  const me = useMember()
  const today = useTodaySummary()

  return (
    <>
      <PageHeader
        eyebrow={today.data ? formatLocalDate(today.data.local_date, me.locale) : ' '}
        title={greetingFor(hourIn(me.time_zone))}
        description="Your day at a glance."
      />
      <BackupReminder />
      <p className="mb-6 inline-flex flex-wrap items-center gap-2 rounded-full bg-card px-3 py-1 text-sm text-muted-foreground shadow-raised">
        <Badge variant="secondary">Summary</Badge>
        Log water, sleep, mood and gratitude in{' '}
        <Link to="/self-care" className="font-bold text-foreground underline underline-offset-2">
          Self-care
        </Link>
        .
      </p>
      <TodayBody me={me} query={today} />
    </>
  )
}

/** The areas Today has a section for. Hidden by the member when none is in `visible_modules`. */
const TODAY_AREAS = ['habits', 'plan', 'self_care', 'journal', 'money'] as const

function TodayBody({ me, query }: { me: Me; query: ReturnType<typeof useTodaySummary> }) {
  if (query.isPending) return <LoadingState label="Loading today" rows={5} />
  if (query.error) return <ErrorState title="Today didn't load" error={query.error} onRetry={() => void query.refetch()} />
  const data: TodaySummary = query.data
  const nothingVisible = !data.habits && !data.plan && !data.mood && !data.water && !data.journal && !data.money

  if (nothingVisible && !TODAY_AREAS.some((area) => me.visible_modules.includes(area))) {
    return (
      <EmptyState
        title="All areas are hidden"
        description="Show at least one area to see it on Today."
        action={
          <Link to="/settings" className="font-bold underline underline-offset-2">
            Open settings
          </Link>
        }
      />
    )
  }

  // Not hidden, yet no section: no area is on this device yet (each module plan fills its own section).
  if (nothingVisible) {
    return <EmptyState title="Nothing here yet" description="Habits, Plan, Self-care, Journal and Money arrive on Today in coming updates." />
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {data.habits ? <HabitsCard habits={data.habits} me={me} date={data.local_date} className="lg:col-span-7" /> : null}
      <div className="grid gap-4 lg:col-span-5">
        {data.mood ? <MoodCard mood={data.mood} me={me} /> : null}
        {data.water ? <WaterCard water={data.water} me={me} /> : null}
      </div>
      {data.plan ? <PlanCard plan={data.plan} me={me} className="lg:col-span-7" /> : null}
      {data.money ? <MoneyCard money={data.money} me={me} className="lg:col-span-5" /> : null}
      {data.journal ? <JournalCard journal={data.journal} className="lg:col-span-12" /> : null}
      <WeekCard className="lg:col-span-12" />
    </div>
  )
}

function SummaryCard({
  titleId,
  title,
  meta,
  children,
  className,
}: {
  titleId: string
  title: string
  meta?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <Card aria-labelledby={titleId} role="region" className={cn('gap-4 py-5 shadow-raised ring-0', className)}>
      <CardHeader className="px-5">
        <CardTitle>
          <h2 id={titleId} className="font-heading text-lg font-semibold">
            {title}
          </h2>
        </CardTitle>
        {meta ? <CardAction className="tabular text-sm text-muted-foreground">{meta}</CardAction> : null}
      </CardHeader>
      <CardContent className="px-5">{children}</CardContent>
    </Card>
  )
}

function HabitsCard({ habits, me, date, className }: { habits: NonNullable<TodaySummary['habits']>; me: Me; date: string; className?: string }) {
  const percent = habits.due_count ? Math.round((habits.completed_count / habits.due_count) * 100) : 0
  return (
    <SummaryCard titleId="today-habits" title="Habits" meta={`${habits.completed_count} of ${habits.due_count} done`} className={className}>
      {habits.items.length === 0 ? (
        <EmptyState
          title="No habits due today"
          description="Habits you add will show here on the days they're planned."
          action={
            <Button asChild variant="outline">
              <Link to="/habits">Open habits</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div
            role="progressbar"
            aria-label="Habits done today"
            aria-valuemin={0}
            aria-valuemax={habits.due_count}
            aria-valuenow={habits.completed_count}
            aria-valuetext={`${habits.completed_count} of ${habits.due_count} habits done`}
            className="mb-4 h-2 overflow-hidden rounded-full bg-track"
          >
            <div className="h-full rounded-full bg-lagoon transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          <ul className="divide-y">
            {habits.items.map((habit) => (
              <HabitRow key={habit.id} habit={habit} me={me} date={date} />
            ))}
          </ul>
        </>
      )}
    </SummaryCard>
  )
}

const STATUS_TEXT: Record<TodayHabit['status'], string> = { done: 'Done', partial: 'In progress', open: 'Not done yet', skipped: 'Skipped today' }

/** Wireframe §2.1: the whole row toggles a check habit (aria-pressed); count habits get a +1 button (FR-HAB-002). */
function HabitRow({ habit, me, date }: { habit: TodayHabit; me: Me; date: string }) {
  const day = useHabitDay()
  const Icon = habit.status === 'done' ? Check : habit.status === 'partial' ? CircleDashed : Circle
  const when = habit.completed_at
    ? formatTime(habit.completed_at, me.time_zone, me.locale)
    : habit.scheduled_time
      ? formatWallTime(habit.scheduled_time, me.locale)
      : null
  const onError = (e: unknown) => toast.error(errorMessage(e))
  const content = (
    <>
      <span
        aria-hidden
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-lg border-2',
          habit.status === 'done' ? 'border-lagoon bg-lagoon text-card' : 'border-input text-muted-foreground',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-bold">{habit.name}</span>
        <span className="text-sm text-muted-foreground">
          {STATUS_TEXT[habit.status]}
          {habit.completion_type === 'count' && habit.daily_target ? ` · ${habit.count} of ${habit.daily_target}` : ''}
        </span>
      </span>
      {when ? <span className="tabular text-sm text-muted-foreground">{when}</span> : null}
    </>
  )

  if (habit.completion_type === 'check') {
    const done = habit.status === 'done'
    return (
      <li>
        <button
          type="button"
          aria-pressed={done}
          disabled={day.isPending}
          onClick={() => day.mutate({ id: habit.id, date, action: done ? { kind: 'uncomplete' } : { kind: 'complete' } }, { onError })}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {content}
        </button>
      </li>
    )
  }
  return (
    <li className="flex items-center gap-3 py-2.5">
      {content}
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={`One more ${habit.name}`}
        disabled={day.isPending || habit.count >= 99}
        onClick={() => day.mutate({ id: habit.id, date, action: { kind: 'complete', count: habit.count + 1 } }, { onError })}
      >
        <Plus aria-hidden />
      </Button>
    </li>
  )
}

function MoodCard({ mood, me }: { mood: NonNullable<TodaySummary['mood']>; me: Me }) {
  const latest = mood.latest
  return (
    <SummaryCard titleId="today-mood" title="How you feel" meta={latest ? formatTime(latest.occurred_at, me.time_zone, me.locale) : 'Not logged'}>
      <div className="flex items-center gap-3">
        <Smile aria-hidden className="size-7 text-plum" />
        <p className="text-lg">{latest ? `Last check-in: ${MOOD_LABELS[latest.mood]}` : 'No check-in yet today.'}</p>
      </div>
      <p className="mt-3 text-sm">
        <Link to="/support" className="font-bold underline underline-offset-2">
          Need support? See resources
        </Link>
      </p>
    </SummaryCard>
  )
}

function WaterCard({ water, me }: { water: NonNullable<TodaySummary['water']>; me: Me }) {
  const percent = Math.min(100, Math.round((water.total_ml / water.goal_ml) * 100))
  const total = formatVolume(water.total_ml, me.units, me.locale)
  const goal = formatVolume(water.goal_ml, me.units, me.locale)
  return (
    <SummaryCard titleId="today-water" title="Water" meta={`${total} of ${goal}`}>
      <div className="flex items-center gap-3">
        <Droplets aria-hidden className="size-6 shrink-0 text-lagoon" />
        <div
          role="progressbar"
          aria-label="Water today"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${total} of ${goal}`}
          className="h-2 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-lagoon" style={{ width: `${percent}%` }} />
        </div>
        <span className="tabular text-sm">{percent}%</span>
      </div>
    </SummaryCard>
  )
}

/** Tasks due today and today's routine blocks (FR-CORE-012, R2). Details live in Plan → Day. */
function PlanCard({ plan, me, className }: { plan: NonNullable<TodaySummary['plan']>; me: Me; className?: string }) {
  const more = plan.tasks_due_count - plan.tasks.length
  return (
    <SummaryCard
      titleId="today-plan"
      title="Plan"
      meta={plan.tasks_due_count ? `${plan.tasks_due_count} ${plan.tasks_due_count === 1 ? 'task' : 'tasks'} due` : 'No tasks due'}
      className={className}
    >
      <div className="space-y-3">
        {plan.overdue_count ? (
          <p className="text-sm">
            <span className="font-bold">{plan.overdue_count}</span> {plan.overdue_count === 1 ? 'task is' : 'tasks are'} past {plan.overdue_count === 1 ? 'its' : 'their'} date.
          </p>
        ) : null}
        {plan.blocks.length ? (
          <ul aria-label="Routine today" className="space-y-1">
            {plan.blocks.map((b) => (
              <li key={`${b.id}-${b.continues_from_previous_day}`} className="flex gap-3 rounded-md border-l-4 border-lagoon bg-lagoon/8 px-2.5 py-1.5 text-sm">
                <span className="tabular w-[6.5rem] shrink-0 text-muted-foreground">
                  {b.continues_from_previous_day ? `Until ${formatWallTime(b.end_time, me.locale)}` : `${formatWallTime(b.start_time, me.locale)}–${formatWallTime(b.end_time, me.locale)}`}
                </span>
                <span className="font-bold">{b.name}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {plan.tasks.length ? (
          <ul aria-label="Tasks due today" className="space-y-1">
            {plan.tasks.map((t) => (
              <li key={t.id} className="flex gap-3 px-2.5 text-sm">
                <span className="tabular w-[6.5rem] shrink-0 text-muted-foreground">{t.due_time ? formatWallTime(t.due_time, me.locale) : 'Any time'}</span>
                <span className="font-bold">{t.title}</span>
                {t.priority === 'high' ? <span className="ml-auto text-muted-foreground">High</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <Link to="/plan/day" className="inline-block text-sm font-bold text-primary underline-offset-4 hover:underline">
          {more > 0 ? `Open your day (${more} more)` : 'Open your day'}
        </Link>
      </div>
    </SummaryCard>
  )
}

function JournalCard({ journal, className }: { journal: NonNullable<TodaySummary['journal']>; className?: string }) {
  return (
    <SummaryCard titleId="today-journal" title="Journal" meta={journal.entry_written ? 'Entry written' : 'No entry yet'} className={className}>
      <div className="flex items-start gap-3">
        <NotebookPen aria-hidden className="mt-1 size-6 shrink-0 text-plum" />
        {journal.entry_written ? (
          <p className="text-lg">You wrote today. Nice.</p>
        ) : journal.prompt ? (
          <blockquote className="font-heading text-xl leading-snug font-semibold tracking-tight">{journal.prompt.text}</blockquote>
        ) : (
          <p className="text-lg">No prompt today. Write whatever is on your mind.</p>
        )}
      </div>
    </SummaryCard>
  )
}

function MoneyCard({ money, me, className }: { money: NonNullable<TodaySummary['money']>; me: Me; className?: string }) {
  const [year, month] = money.month.split('-').map(Number)
  const monthLabel = new Intl.DateTimeFormat(me.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)))
  return (
    <SummaryCard titleId="today-money" title="Money this month" meta={monthLabel} className={className}>
      <div className="flex items-center gap-3">
        <Wallet aria-hidden className="size-6 shrink-0 text-night" />
        <p className="tabular font-heading text-3xl font-extrabold tracking-tight">
          {formatMoney(money.spent.amount_minor, money.spent.currency, me.locale)}
        </p>
      </div>
      <CardDescription className="mt-2">Spent so far this month.</CardDescription>
    </SummaryCard>
  )
}

/** "Your week" (wireframe §2.3, UX-D2 option a): the phone route to Insights. A link only; the figures stay on Insights. */
function WeekCard({ className }: { className?: string }) {
  return (
    <SummaryCard titleId="today-week" title="Your week" className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">Habits, mood, sleep, water, spending and journal, added up for the week so far.</p>
        <Button asChild variant="secondary">
          <Link to="/insights">See your week</Link>
        </Button>
      </div>
    </SummaryCard>
  )
}
