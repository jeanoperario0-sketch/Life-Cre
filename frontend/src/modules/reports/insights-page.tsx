import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import type { Me } from '@/modules/auth/api'
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { currentMonth, isMonth } from '@/modules/finance/money'
import { useReport, type PeriodReport, type ReportRequest } from './api'
import { hoursAndMinutes, periodLabel } from './format'

/**
 * Insights (FR-RPT-001, US-120; calendar months per EC-19). Descriptive figures from the member's own records:
 * no scores, advice or cause claims (FR-EMO-005). Hidden areas are left out (US-120 AC2).
 */
const isWeek = (v: string | null): v is string => v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function InsightsPage() {
  const me = useMember()
  const [params, setParams] = useSearchParams()
  const month = params.get('month')
  const week = params.get('week')
  const request: ReportRequest = isMonth(month) ? { kind: 'month', month } : { kind: 'week', week: isWeek(week) ? week : null }
  const report = useReport(request)

  const go = (kind: 'week' | 'month', key: string | null) =>
    setParams(key ? { [kind]: key } : kind === 'month' ? { month: currentMonth(me.time_zone) } : {}, { replace: true })

  return (
    <>
      <PageHeader
        title={request.kind === 'week' ? 'Your week' : 'Your month'}
        description="What you logged, added up. Nothing here is a score or advice."
      />
      <PeriodTabs kind={request.kind} onChange={(kind) => go(kind, null)} />
      {report.isPending ? (
        <LoadingState label="Loading your report" rows={4} />
      ) : report.error ? (
        <ErrorState title="Your report didn't load" error={report.error} onRetry={() => void report.refetch()} />
      ) : (
        <ReportBody report={report.data} me={me} onGo={(key) => go(report.data.kind, key)} stale={report.isPlaceholderData} />
      )}
    </>
  )
}

function PeriodTabs({ kind, onChange }: { kind: 'week' | 'month'; onChange: (kind: 'week' | 'month') => void }) {
  return (
    <div role="group" aria-label="Report period" className="mb-5 inline-flex gap-1 rounded-xl bg-muted p-1">
      {(['week', 'month'] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={kind === k}
          onClick={() => onChange(k)}
          className={cn(
            'inline-flex min-h-9 items-center rounded-lg px-3.5 text-sm font-bold text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none',
            kind === k && 'bg-card text-foreground shadow-raised',
          )}
        >
          {k === 'week' ? 'Week' : 'Month'}
        </button>
      ))}
    </div>
  )
}

function ReportBody({ report, me, onGo, stale }: { report: PeriodReport; me: Me; onGo: (key: string) => void; stale: boolean }) {
  const label = periodLabel(report, me.locale)
  const unit = report.kind === 'week' ? 'week' : 'month'
  const previous = periodLabel({ kind: report.kind, period: { ...report.period, key: report.period.previous, ...rangeOf(report.kind, report.period.previous) } }, me.locale)
  const sections = [report.habits, report.mood, report.sleep, report.water, report.spending, report.journal]

  return (
    <div className={cn('grid gap-5', stale && 'opacity-60 motion-safe:transition-opacity')} aria-busy={stale}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Previous ${unit}, ${previous}`} onClick={() => onGo(report.period.previous)}>
            <ChevronLeft aria-hidden />
          </Button>
          <p aria-live="polite" className="min-w-44 text-center font-heading text-lg font-bold">
            {label}
          </p>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={report.period.next ? `Next ${unit}` : `Next ${unit} hasn't started`}
            disabled={!report.period.next}
            onClick={() => report.period.next && onGo(report.period.next)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        {report.period.in_progress ? <p className="text-sm text-muted-foreground">So far. This {unit} isn&apos;t over yet.</p> : null}
      </div>

      {sections.every((s) => s === null) ? (
        <EmptyState title="Every area is hidden" description="Show an area again to see it in your report." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {report.habits ? <HabitsTile habits={report.habits} /> : null}
          {report.mood ? <MoodTile mood={report.mood} locale={me.locale} /> : null}
          {report.sleep ? <SleepTile sleep={report.sleep} /> : null}
          {report.water ? <WaterTile water={report.water} unit={unit} /> : null}
          {report.spending ? <SpendingTile spending={report.spending} locale={me.locale} month={report.kind === 'month' ? report.period.key : null} /> : null}
          {report.journal ? <JournalTile journal={report.journal} /> : null}
        </div>
      )}
      <p className="text-sm text-muted-foreground">Counted from your own records in your time zone ({report.time_zone}).</p>
    </div>
  )
}

/** from/to for the previous key, only used to label the "Previous" button. */
function rangeOf(kind: 'week' | 'month', key: string): { from: string; to: string } {
  if (kind === 'month') return { from: `${key}-01`, to: `${key}-01` }
  const end = new Date(`${key}T00:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 6)
  return { from: key, to: end.toISOString().slice(0, 10) }
}

type Tone = 'lagoon' | 'plum' | 'night'
const TONE: Record<Tone, string> = { lagoon: 'bg-lagoon', plum: 'bg-plum', night: 'bg-night' }

function Tile({ id, title, tone, figure, caption, children }: { id: string; title: string; tone: Tone; figure: ReactNode; caption: ReactNode; children?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="relative grid content-start gap-3 overflow-hidden rounded-xl border bg-card p-5 shadow-raised">
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-1', TONE[tone])} />
      <h2 id={id} className="font-heading text-lg font-semibold">
        {title}
      </h2>
      <p className="tabular text-[clamp(1.75rem,3.2vw,2.25rem)] leading-none font-medium tracking-tight">{figure}</p>
      <p className="text-sm text-muted-foreground">{caption}</p>
      {children}
    </section>
  )
}

function Meter({ label, percent, tone }: { label: string; percent: number; tone: Tone }) {
  return (
    <div role="img" aria-label={label} className="h-2.5 overflow-hidden rounded-full bg-track">
      <div className={cn('h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500', TONE[tone])} style={{ width: `${Math.min(percent, 100)}%` }} />
    </div>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function HabitsTile({ habits }: { habits: NonNullable<PeriodReport['habits']> }) {
  if (habits.expected === 0) {
    return <Tile id="report-habits" title="Habits" tone="lagoon" figure="—" caption="No habit days were due." />
  }
  return (
    <Tile
      id="report-habits"
      title="Habits"
      tone="lagoon"
      figure={
        <>
          {habits.done} <span className="text-muted-foreground">of {habits.expected}</span>
        </>
      }
      caption={`Habit days done · ${habits.percent}% · ${plural(habits.tracked, 'habit', 'habits')}`}
    >
      <Meter label={`${habits.done} of ${habits.expected} habit days done, ${habits.percent}%`} percent={habits.percent ?? 0} tone="lagoon" />
    </Tile>
  )
}

/** Average on the 1–5 check-in scale, marked on the scale itself rather than as a coloured verdict. */
function MoodTile({ mood, locale }: { mood: NonNullable<PeriodReport['mood']>; locale: string }) {
  if (mood.average === null) {
    return <Tile id="report-mood" title="Mood" tone="plum" figure="—" caption="No mood check-ins." />
  }
  const value = Number(mood.average)
  const shown = value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const position = ((value - 1) / 4) * 100
  return (
    <Tile id="report-mood" title="Mood" tone="plum" figure={shown} caption={`Average of ${plural(mood.checkins, 'check-in', 'check-ins')}, on a scale of 1 (low) to 5 (great)`}>
      <div role="img" aria-label={`Average mood ${shown} on a scale of 1 to 5`} className="grid gap-1">
        <div className="relative h-2.5 rounded-full bg-track">
          <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-plum shadow-raised" style={{ left: `${position}%` }} />
        </div>
        <div aria-hidden className="tabular flex justify-between text-xs text-muted-foreground">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
      </div>
    </Tile>
  )
}

function SleepTile({ sleep }: { sleep: NonNullable<PeriodReport['sleep']> }) {
  if (sleep.average_minutes === null) {
    return <Tile id="report-sleep" title="Sleep" tone="night" figure="—" caption="No sleep logged." />
  }
  return <Tile id="report-sleep" title="Sleep" tone="night" figure={hoursAndMinutes(sleep.average_minutes)} caption={`Average over ${plural(sleep.nights, 'night', 'nights')}`} />
}

function WaterTile({ water, unit }: { water: NonNullable<PeriodReport['water']>; unit: string }) {
  const percent = water.days ? Math.floor((water.goal_met_days * 100) / water.days) : 0
  return (
    <Tile
      id="report-water"
      title="Water"
      tone="lagoon"
      figure={
        <>
          {water.goal_met_days} <span className="text-muted-foreground">of {water.days}</span>
        </>
      }
      caption={`Days you reached your water goal this ${unit}`}
    >
      <Meter label={`Water goal reached on ${water.goal_met_days} of ${water.days} days`} percent={percent} tone="lagoon" />
    </Tile>
  )
}

function SpendingTile({ spending, locale, month }: { spending: NonNullable<PeriodReport['spending']>; locale: string; month: string | null }) {
  const fmt = (minor: number) => formatMoney(minor, spending.currency, locale, spending.currency_minor_unit ?? undefined)
  const top = spending.categories.slice(0, 5)
  const rest = spending.categories.length - top.length
  return (
    <Tile
      id="report-spending"
      title="Spending"
      tone="night"
      figure={fmt(spending.total_minor)}
      caption={spending.count ? `Across ${plural(spending.count, 'expense', 'expenses')}` : 'No expenses recorded.'}
    >
      {top.length ? (
        <ul className="grid gap-2.5">
          {top.map((c) => (
            <li key={c.category_id} className="grid gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="tabular shrink-0">{fmt(c.amount_minor)}</span>
              </div>
              <Meter label={`${c.name}: ${c.percent}% of spending`} percent={c.percent} tone="night" />
            </li>
          ))}
        </ul>
      ) : null}
      {rest > 0 ? <p className="text-sm text-muted-foreground">and {plural(rest, 'more category', 'more categories')}</p> : null}
      <Link to={month ? `/money?month=${month}` : '/money'} className="text-sm font-bold underline underline-offset-4 hover:text-foreground">
        Open Money
      </Link>
    </Tile>
  )
}

function JournalTile({ journal }: { journal: NonNullable<PeriodReport['journal']> }) {
  return <Tile id="report-journal" title="Journal" tone="plum" figure={journal.entries} caption={journal.entries === 1 ? 'Entry written' : 'Entries written'} />
}
