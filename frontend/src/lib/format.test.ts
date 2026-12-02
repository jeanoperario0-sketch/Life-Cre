import { describe, expect, it } from 'vitest'
import { currencyExponent, formatLocalDate, formatMoney, formatVolume, formatWallTime, greetingFor, hourIn } from './format'

describe('formatMoney (integer minor units, no float maths)', () => {
  it('formats two-decimal currencies exactly', () => {
    expect(formatMoney(12830, 'PHP', 'en-PH')).toBe('₱128.30')
    expect(formatMoney(1, 'USD', 'en-US')).toBe('$0.01')
  })
  it('formats zero- and three-decimal currencies', () => {
    expect(currencyExponent('JPY')).toBe(0)
    expect(currencyExponent('KWD')).toBe(3)
    expect(formatMoney(1250, 'JPY', 'en-US')).toBe('¥1,250')
    expect(formatMoney(1005, 'KWD', 'en-US').replace(/ /g, ' ')).toBe('KWD 1.005')
  })
  it('keeps precision for values that are inexact in binary floating point', () => {
    expect(formatMoney(999999999999999, 'USD', 'en-US')).toBe('$9,999,999,999,999.99')
  })
})

describe('formatLocalDate', () => {
  it('never shifts a date-only value across time zones', () => {
    expect(formatLocalDate('2026-12-01', 'en-GB')).toBe('Tuesday, 1 December 2026')
    expect(formatLocalDate('2028-02-29', 'en-US', 'short')).toBe('Tue, Feb 29')
  })
})

describe('formatWallTime', () => {
  it('formats a local HH:MM in the member locale without a zone shift', () => {
    expect(formatWallTime('19:00', 'en-US')).toBe('07:00 PM')
    expect(formatWallTime('19:00', 'en-GB')).toBe('19:00')
  })
})

describe('formatVolume', () => {
  it('uses the member units', () => {
    expect(formatVolume(750, 'metric', 'en')).toBe('750 ml')
    expect(formatVolume(2000, 'imperial', 'en')).toBe('68 fl oz')
  })
})

describe('greeting', () => {
  it('follows the hour in the member time zone', () => {
    const instant = new Date('2026-12-01T00:30:00Z')
    expect(hourIn('Asia/Manila', instant)).toBe(8)
    expect(hourIn('America/New_York', instant)).toBe(19)
    expect(greetingFor(8)).toBe('Good morning')
    expect(greetingFor(19)).toBe('Good evening')
    expect(greetingFor(3)).toBe('Still up?')
  })
})
