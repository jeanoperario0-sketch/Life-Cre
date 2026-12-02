import { formatLocalDate, formatTime, formatWallTime } from '@/lib/format'
import { addDays, utcToWallTime } from '@/lib/zoned-time'
import type { CalendarRange, Occurrence, PlannerBlock, PlannerTask, Priority } from './api'

export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High' }
export const REPEAT_LABEL = { none: 'Does not repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' } as const

/** ISO weekday 1 (Mon) .. 7 (Sun) of a local date. */
export function isoDay(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return js === 0 ? 7 : js
}

/** First day of the week holding `date`, using the member's week start (1 = Monday). */
export function weekStart(date: string, weekStartsOn: number): string {
  return addDays(date, -((isoDay(date) - weekStartsOn + 7) % 7))
}

/** The 6-week grid (42 days) that shows the month of `date`. */
export function monthGrid(date: string, weekStartsOn: number): { first: string; from: string; to: string } {
  const first = `${date.slice(0, 7)}-01`
  const from = weekStart(first, weekStartsOn)
  return { first, from, to: addDays(from, 41) }
}

export function shiftMonth(date: string, months: number): string {
  const [y, m] = date.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + months, 1))
  return d.toISOString().slice(0, 10)
}

export function blockTimes(b: Pick<PlannerBlock, 'start_time' | 'end_time'>, locale: string): string {
  return `${formatWallTime(b.start_time, locale)}–${formatWallTime(b.end_time, locale)}`
}

export function occurrenceTimes(o: Occurrence, timeZone: string, locale: string): string {
  if (o.is_all_day || !o.starts_at || !o.ends_at) return 'All day'
  return `${formatTime(o.starts_at, timeZone, locale)}–${formatTime(o.ends_at, timeZone, locale)}`
}

/** Local dates an occurrence covers in the member's zone (all-day spans and timed events past midnight). */
export function occurrenceDates(o: Occurrence, timeZone: string): string[] {
  const start = o.is_all_day ? o.start_date! : utcToWallTime(o.starts_at!, timeZone).date
  let end = o.is_all_day ? o.end_date! : utcToWallTime(o.ends_at!, timeZone).date
  // An event ending exactly at midnight does not spill into the next day.
  if (!o.is_all_day && utcToWallTime(o.ends_at!, timeZone).time === '00:00' && end > start) end = addDays(end, -1)
  const out: string[] = []
  for (let d = start; d <= end && out.length < 42; d = addDays(d, 1)) out.push(d)
  return out
}

export interface DayItems {
  blocks: PlannerBlock[]
  tasks: PlannerTask[]
  events: Occurrence[]
}

/** Groups a calendar range by local date. Blocks repeat on their weekdays. */
export function groupByDay(range: CalendarRange, timeZone: string): Map<string, DayItems> {
  const days = new Map<string, DayItems>()
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const iso = isoDay(d)
    days.set(d, { blocks: range.blocks.filter((b) => b.weekdays.includes(iso)), tasks: [], events: [] })
  }
  for (const t of range.tasks) if (t.due_date) days.get(t.due_date)?.tasks.push(t)
  for (const o of range.events) for (const d of occurrenceDates(o, timeZone)) days.get(d)?.events.push(o)
  return days
}

export function dueLabel(t: PlannerTask, locale: string): string {
  return t.due_date ? `due ${formatLocalDate(t.due_date, locale, 'short')}` : ''
}

/** "Every day", "Weekdays", "Weekends" or the short day names, in ISO order. */
export function daysLabel(weekdays: number[], locale: string): string {
  const days = [...weekdays].sort()
  const key = days.join('')
  if (key === '1234567') return 'Every day'
  if (key === '12345') return 'Weekdays'
  if (key === '67') return 'Weekends'
  return days.map((d) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d)))).join(', ')
}
