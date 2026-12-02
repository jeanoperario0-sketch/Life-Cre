import { cn } from '@/lib/utils'
import type { HabitDayStatus } from './api'
import { DAY_WORDS } from './format'

/** The last seven days of one habit, as shapes rather than colours alone (NFR-A11Y). Words: DAY_WORDS in ./format. */
function shortDay(date: string, locale: string): { weekday: string; full: string } {
  const d = new Date(`${date}T00:00:00Z`)
  return {
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(d),
    full: new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d),
  }
}

export function DayMark({ status, className }: { status: HabitDayStatus; className?: string }) {
  return (
    <span
      aria-hidden
      data-status={status}
      className={cn(
        'block size-4 rounded-[5px]',
        status === 'done' && 'bg-lagoon',
        status === 'partial' && 'border-2 border-lagoon bg-[linear-gradient(to_top,var(--lagoon)_50%,transparent_50%)]',
        status === 'skipped' && 'border-2 border-input bg-[repeating-linear-gradient(135deg,var(--input)_0_1.5px,transparent_1.5px_5px)]',
        (status === 'missed' || status === 'open') && 'border-2 border-input',
        status === 'pending' && 'border-2 border-dashed border-lagoon',
        (status === 'unscheduled' || status === 'not_tracked') && 'mx-auto my-[5px] size-1.5 rounded-full bg-input/60',
        className,
      )}
    />
  )
}

export function HabitRibbon({ days, locale, name }: { days: { date: string; status: HabitDayStatus }[]; locale: string; name: string }) {
  return (
    <ol aria-label={`${name}, last 7 days`} className="flex items-end gap-1.5">
      {days.map((d) => {
        const { weekday, full } = shortDay(d.date, locale)
        return (
          <li key={d.date} className="grid w-4 justify-items-center gap-1">
            <DayMark status={d.status} />
            <span aria-hidden className="tabular text-[0.65rem] leading-none text-muted-foreground">
              {weekday}
            </span>
            <span className="sr-only">
              {full}: {DAY_WORDS[d.status]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Shown once under the list so the shapes are learnable without hovering. */
export function RibbonLegend() {
  const items: [HabitDayStatus, string][] = [
    ['done', 'Done'],
    ['partial', 'Partly done'],
    ['skipped', 'Skipped'],
    ['missed', 'Not done'],
    ['unscheduled', 'Off day'],
  ]
  return (
    <ul aria-label="What the day marks mean" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
      {items.map(([status, label]) => (
        <li key={status} className="flex items-center gap-1.5">
          <span className="grid size-4 place-items-center">
            <DayMark status={status} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  )
}
