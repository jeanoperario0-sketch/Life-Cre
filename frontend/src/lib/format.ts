/** Display formatting. Values arrive from the API already in the member's terms (ADR-0006, ADR-0007). */

export type Units = 'metric' | 'imperial'

const ML_PER_US_FL_OZ = 29.5735295625

/** Formats a `YYYY-MM-DD` local date without shifting it through a time zone. */
export function formatLocalDate(localDate: string, locale: string, style: 'long' | 'short' = 'long'): string {
  const [y, m, d] = localDate.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: style === 'long' ? 'long' : 'short',
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: style === 'long' ? 'numeric' : undefined,
  }).format(date)
}

/** Formats an ISO instant as wall-clock time in the member's time zone. */
export function formatTime(isoInstant: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(isoInstant))
}

/** Formats a local wall-clock time `HH:MM` (no date, no zone) in the member's locale. */
export function formatWallTime(hhmm: string, locale: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }).format(new Date(Date.UTC(2000, 0, 1, h, m)))
}

/** Minor-unit exponent for a currency, from the runtime's ISO 4217 data (JPY 0, USD 2, KWD 3). */
export function currencyExponent(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
}

/** Formats integer minor units exactly; no floating-point arithmetic on the stored value. */
export function formatMoney(amountMinor: number, currency: string, locale: string, exponentOverride?: number): string {
  const exponent = exponentOverride ?? currencyExponent(currency)
  const negative = amountMinor < 0
  const digits = Math.abs(amountMinor).toString().padStart(exponent + 1, '0')
  const major = exponent === 0 ? digits : `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  })
  // Intl accepts decimal strings exactly ("1234.56"), avoiding binary float rounding.
  return formatter.format(`${negative ? '-' : ''}${major}` as unknown as number)
}

export function formatVolume(ml: number, units: Units, locale: string): string {
  if (units === 'imperial') {
    const oz = ml / ML_PER_US_FL_OZ
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(oz)} fl oz`
  }
  return `${new Intl.NumberFormat(locale).format(ml)} ml`
}

export function greetingFor(hour: number): string {
  if (hour < 5) return 'Still up?'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/** Current hour in the member's time zone. */
export function hourIn(timeZone: string, now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now)
  return Number.parseInt(hour, 10)
}

export const MOOD_LABELS: Record<number, string> = { 1: 'Low', 2: 'Meh', 3: 'Okay', 4: 'Good', 5: 'Great' }
