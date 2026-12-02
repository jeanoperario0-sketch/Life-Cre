import { describe, expect, it } from 'vitest'
import { amountExample, minorToInput, monthLabel, normaliseAmount, shiftMonth } from './money'

/* ADR-0021: string-only amount handling; the same refusals as the server. */
describe('normaliseAmount', () => {
  it('accepts exact amounts up to the currency decimal places', () => {
    expect(normaliseAmount('12.50', 2, 'USD', 'en-US')).toEqual({ value: '12.50' })
    expect(normaliseAmount(' 12 ', 2, 'USD', 'en-US')).toEqual({ value: '12' })
    expect(normaliseAmount('1250', 0, 'JPY', 'ja-JP')).toEqual({ value: '1250' })
    expect(normaliseAmount('1.234', 3, 'KWD', 'en-US')).toEqual({ value: '1.234' })
    expect(normaliseAmount('9999999999999.99', 2, 'USD', 'en-US')).toEqual({ value: '9999999999999.99' })
  })

  it('refuses extra decimals, zero, negatives and grouping instead of guessing', () => {
    expect(normaliseAmount('12.505', 2, 'USD', 'en-US')).toEqual({ error: 'USD has 2 decimal places. Enter an amount like 12.50.' })
    expect(normaliseAmount('12.5', 0, 'JPY', 'en-US')).toEqual({ error: 'JPY has no decimal places. Enter a whole amount, like 1250.' })
    for (const bad of ['0', '0.00', '-1', '1,000.00', '1e3', '', 'abc', '.5']) {
      expect(normaliseAmount(bad, 2, 'USD', 'en-US')).toEqual({ error: 'Enter an amount greater than 0, like 12.50.' })
    }
    expect(normaliseAmount('10000000000000.00', 2, 'USD', 'en-US')).toEqual({ error: 'This amount is too large.' })
  })

  it('reads the locale decimal comma', () => {
    expect(normaliseAmount('12,50', 2, 'EUR', 'de-DE')).toEqual({ value: '12.50' })
    expect(normaliseAmount('1.000,50', 2, 'EUR', 'de-DE')).toEqual({ error: 'Enter an amount greater than 0, like 12,50.' })
  })
})

describe('helpers', () => {
  it('turns minor units back into editable text without floats', () => {
    expect(minorToInput(1250, 2)).toBe('12.50')
    expect(minorToInput(5, 2)).toBe('0.05')
    expect(minorToInput(1250, 0)).toBe('1250')
    expect(minorToInput(999999999999999, 2)).toBe('9999999999999.99')
    expect(amountExample(3)).toBe('12.500')
  })

  it('moves across year ends and names months', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2028-02', 0)).toBe('2028-02')
    expect(monthLabel('2026-12', 'en-US')).toBe('December 2026')
  })
})
