import type { Me } from '@/modules/auth/api'
import { currencyExponent, formatMoney } from '@/lib/format'
import { todayIn } from '@/lib/zoned-time'

/**
 * Amount input and display (ADR-0021 §2). Everything works on strings and integer minor units:
 * the app never turns an amount into a binary float.
 */

export function exponentOf(me: Pick<Me, 'currency' | 'currency_minor_unit'>): number {
  return me.currency_minor_unit ?? currencyExponent(me.currency)
}

export function money(me: Pick<Me, 'currency' | 'currency_minor_unit' | 'locale'>, minor: number): string {
  return formatMoney(minor, me.currency, me.locale, exponentOf(me))
}

/** The example in messages matches the server's: 12.50, 1250 for no decimals, 12.500 for three. */
export function amountExample(exponent: number): string {
  return exponent === 0 ? '1250' : `12.${'5'.padEnd(exponent, '0')}`
}

/**
 * Normalises what the member typed to the decimal string the API takes ("12.50"). The locale's decimal
 * separator is accepted ("12,50" in de-DE). Grouping separators are refused rather than guessed.
 * Returns the error text the server would give, so the member sees it before sending.
 */
export function normaliseAmount(input: string, exponent: number, currency: string, locale: string): { value: string } | { error: string } {
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.'
  let text = input.replace(/\s/g, '')
  if (decimal !== '.') {
    if (text.includes('.')) return { error: `Enter an amount greater than 0, like ${amountExample(exponent).replace('.', decimal)}.` }
    text = text.replace(decimal, '.')
  }
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(text)
  const example = amountExample(exponent)
  if (!match) return { error: `Enter an amount greater than 0, like ${example}.` }
  const fraction = match[2] ?? ''
  if (fraction.length > exponent) {
    return { error: exponent === 0 ? `${currency} has no decimal places. Enter a whole amount, like ${example}.` : `${currency} has ${exponent} decimal places. Enter an amount like ${example}.` }
  }
  const digits = (match[1] + fraction.padEnd(exponent, '0')).replace(/^0+/, '')
  if (digits === '') return { error: `Enter an amount greater than 0, like ${example}.` }
  if (digits.length > 15) return { error: 'This amount is too large.' }
  return { value: fraction ? `${match[1]}.${fraction}` : match[1] }
}

/** Minor units back to an editable decimal string with no grouping: 1250 → "12.50". */
export function minorToInput(minor: number, exponent: number): string {
  const digits = String(minor).padStart(exponent + 1, '0')
  return exponent === 0 ? digits : `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`
}

export function currentMonth(timeZone: string): string {
  return todayIn(timeZone).slice(0, 7)
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const index = y * 12 + (m - 1) + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

export function monthLabel(month: string, locale: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
}

export function isMonth(value: string | null): value is string {
  return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}
