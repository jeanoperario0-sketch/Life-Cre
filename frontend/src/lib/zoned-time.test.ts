import { describe, expect, it } from 'vitest'
import { addDays, formatDuration, todayIn, utcToWallTime, wallTimeToUtc } from './zoned-time'

describe('zoned time (ADR-0006)', () => {
  it('converts wall time in the profile zone to UTC', () => {
    expect(wallTimeToUtc('2026-12-01', '23:30', 'Asia/Manila')).toBe('2026-12-01T15:30:00Z')
    expect(wallTimeToUtc('2026-12-02', '07:00', 'Asia/Manila')).toBe('2026-12-01T23:00:00Z')
    expect(wallTimeToUtc('2026-12-01', '05:45', 'Asia/Kathmandu')).toBe('2026-12-01T00:00:00Z')
  })

  it('handles daylight-saving changes in New York', () => {
    expect(wallTimeToUtc('2026-03-07', '21:00', 'America/New_York')).toBe('2026-03-08T02:00:00Z') // EST
    expect(wallTimeToUtc('2026-03-08', '21:00', 'America/New_York')).toBe('2026-03-09T01:00:00Z') // EDT
  })

  it('returns null for incomplete input instead of throwing', () => {
    expect(wallTimeToUtc('', '07:00', 'Asia/Manila')).toBeNull()
    expect(wallTimeToUtc('2026-12-01', '', 'Asia/Manila')).toBeNull()
  })

  it('round-trips instants to wall time', () => {
    expect(utcToWallTime('2026-12-01T15:30:00Z', 'Asia/Manila')).toEqual({ date: '2026-12-01', time: '23:30' })
    expect(utcToWallTime('2026-12-01T11:30:00Z', 'Pacific/Kiritimati')).toEqual({ date: '2026-12-02', time: '01:30' })
  })

  it('computes today in the profile zone, not the device zone', () => {
    expect(todayIn('Pacific/Kiritimati', new Date('2026-12-01T11:30:00Z'))).toBe('2026-12-02')
    expect(todayIn('Pacific/Pago_Pago', new Date('2026-12-01T05:00:00Z'))).toBe('2026-11-30')
  })

  it('adds days across month and leap boundaries', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
  })

  it('formats durations', () => {
    expect(formatDuration(450)).toBe('7 h 30 min')
    expect(formatDuration(480)).toBe('8 h')
    expect(formatDuration(30)).toBe('30 min')
  })
})
