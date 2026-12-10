/** Currency choices for setup: the device region picks the default; the member can change it. */

const EURO_REGIONS = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK']

const BY_REGION: Record<string, string> = {
  PH: 'PHP',
  US: 'USD',
  GB: 'GBP',
  JP: 'JPY',
  IN: 'INR',
  AU: 'AUD',
  CA: 'CAD',
  SG: 'SGD',
  NZ: 'NZD',
  ...Object.fromEntries(EURO_REGIONS.map((region) => [region, 'EUR'])),
}

const FALLBACK = 'USD'

/** `en-PH` and `fil` both give PHP; unknown regions and malformed tags give USD. */
export function defaultCurrency(language: string): string {
  try {
    const region = new Intl.Locale(language).maximize().region
    return (region && BY_REGION[region]) || FALLBACK
  } catch {
    return FALLBACK
  }
}

const COMMON = ['AUD', 'CAD', 'CHF', 'CNY', 'EUR', 'GBP', 'HKD', 'IDR', 'INR', 'JPY', 'KRW', 'MYR', 'NZD', 'PHP', 'SGD', 'THB', 'USD', 'VND']

/** ISO 4217 codes this browser knows, sorted; a short common list where `Intl.supportedValuesOf` is missing. */
export function currencyCodes(): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : COMMON
  return [...new Set([...supported, ...Object.values(BY_REGION)])].sort()
}

let names: Intl.DisplayNames | null | undefined

/** "PHP · Philippine Peso"; just the code when the browser has no display names. */
export function currencyLabel(code: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(['en'], { type: 'currency' })
    } catch {
      names = null
    }
  }
  const name = names?.of(code)
  return name && name !== code ? `${code} · ${name}` : code
}
