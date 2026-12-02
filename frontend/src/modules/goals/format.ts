import type { Goal } from './api'

/** Progress text, for the bar's value text and for display. Percent comes from the server (08-planning-rules §3). */
export function progressText(goal: Goal, locale: string): string {
  const pct = goal.progress.percent
  if (goal.progress_method === 'numeric') {
    const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 })
    return `${n.format(goal.current_value ?? 0)} of ${n.format(goal.target_value ?? 0)} ${goal.unit ?? ''}`.trim() + (pct === null ? '' : `, ${pct}%`)
  }
  if (!goal.progress.milestones_total) return 'No milestones yet'
  return `${goal.progress.milestones_done} of ${goal.progress.milestones_total} milestones, ${pct}%`
}

export const STATUS_WORDS: Record<Goal['status'], string> = { active: 'Active', completed: 'Completed', abandoned: 'Set aside', archived: 'Archived' }

/** Target dates can be a year or more away, so the year always shows. */
export function formatTargetDate(date: string, locale: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)))
}
