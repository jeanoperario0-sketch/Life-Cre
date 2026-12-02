/**
 * Wall-clock time in the member's profile time zone ⇄ UTC instants (ADR-0006).
 * The browser's own zone is never used: a member travelling keeps their profile zone until they change it.
 */

function offsetMinutes(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUtc - instantMs) / 60_000)
}

/**
 * `YYYY-MM-DD` + `HH:MM` in `timeZone` → ISO 8601 UTC, or null while the input is incomplete.
 * Skipped DST times move forward, as clocks do.
 */
export function wallTimeToUtc(date: string, time: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const naive = Date.UTC(y, m - 1, d, hh, mm)
  if (Number.isNaN(naive)) return null
  // Two passes settle the offset around DST transitions.
  let instant = naive - offsetMinutes(naive, timeZone) * 60_000
  instant = naive - offsetMinutes(instant, timeZone) * 60_000
  return new Date(instant).toISOString().replace('.000Z', 'Z')
}

/** ISO instant → { date, time } as shown on a clock in `timeZone`. */
export function utcToWallTime(iso: string, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return utcToWallTime(now.toISOString(), timeZone).date
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
