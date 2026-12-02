import type { Habit, HabitDayStatus } from './api'

/**
 * Words for habit day states. Supportive by design:
 * a day that wasn't done is a quiet outline, never red, and the words say "Not done", not "missed" (ADR-0018).
 */
export const DAY_WORDS: Record<HabitDayStatus, string> = {
  done: 'Done',
  partial: 'Partly done',
  skipped: 'Skipped',
  missed: 'Not done',
  open: 'Not done',
  pending: 'Today, not done yet',
  unscheduled: 'Off day',
  not_tracked: 'Before this habit started',
}

/** ISO weekday 1..7 to a local name (2024-01-01 was a Monday). */
export function dayName(iso: number, locale: string, style: 'short' | 'long' = 'short'): string {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, iso)))
}

export function scheduleLabel(habit: Pick<Habit, 'schedule'>, locale: string): string {
  const s = habit.schedule
  if (s.type === 'daily') return 'Every day'
  if (s.type === 'times_per_week') return `${s.times_per_week} ${s.times_per_week === 1 ? 'time' : 'times'} a week`
  const days = s.weekdays ?? []
  return days.length === 7 ? 'Every day' : days.map((d) => dayName(d, locale)).join(', ')
}

/** Supportive summary: streak only when there is one and the member shows streaks; rates always (FR-HAB-003, ADR-0018). */
export function statsLine(habit: Habit): string {
  const parts: string[] = []
  const { current_streak, longest_streak, streak_unit, rate_30 } = habit.stats
  const unit = streak_unit === 'weeks' ? 'week' : 'day'
  if (current_streak) parts.push(`${current_streak}-${unit} streak`)
  if (longest_streak && longest_streak > (current_streak ?? 0)) parts.push(`best ${longest_streak} ${unit}s`)
  if (rate_30 !== null) parts.push(`${rate_30}% of planned days in the last 30`)
  return parts.join(' · ')
}
