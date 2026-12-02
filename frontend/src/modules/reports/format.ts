import { monthLabel } from '@/modules/finance/money'
import type { PeriodReport } from './api'

/** "Nov 23 – 29, 2026" for a week, "November 2026" for a month, in the member's locale. */
export function periodLabel(report: Pick<PeriodReport, 'kind' | 'period'>, locale: string): string {
  if (report.kind === 'month') return monthLabel(report.period.key, locale)
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return fmt.formatRange(new Date(`${report.period.from}T00:00:00Z`), new Date(`${report.period.to}T00:00:00Z`))
}

/** 430 → "7 h 10 min". */
export function hoursAndMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h} h ${m} min` : `${h} h`
}
