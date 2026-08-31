/**
 * Everything is compared in USD. Rates refresh from a free, key-less endpoint
 * and fall back to a static table so the app never hard-fails on FX.
 */

// Units of currency per 1 USD. Rough, but only used to rank deals.
const FALLBACK_RATES: Record<string, number> = {
  USD: 1, EUR: 0.92, GBP: 0.79, CHF: 0.88, SEK: 10.5, NOK: 10.7, DKK: 6.9, PLN: 3.95,
  CZK: 23.2, HUF: 360, RON: 4.57, BGN: 1.8, TRY: 34, RUB: 92, UAH: 41,
  CAD: 1.37, MXN: 18.5, BRL: 5.5, ARS: 980, CLP: 950, COP: 4200, PEN: 3.75,
  AUD: 1.52, NZD: 1.65, JPY: 152, CNY: 7.2, HKD: 7.8, TWD: 32.3, KRW: 1350,
  SGD: 1.33, MYR: 4.4, THB: 34.5, IDR: 15800, PHP: 57.5, VND: 25400, INR: 84,
  PKR: 278, BDT: 120, LKR: 295, NPR: 134,
  AED: 3.67, SAR: 3.75, QAR: 3.64, KWD: 0.31, ILS: 3.7, EGP: 48.5,
  ZAR: 17.8, NGN: 1650, KES: 129, GHS: 15.8, MAD: 9.9, TND: 3.1,
}

export const COUNTRY_CURRENCY: Record<string, string> = {
  US: 'USD', CA: 'CAD', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN',
  GB: 'GBP', IE: 'EUR', NL: 'EUR', BE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR',
  PT: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR',
  LT: 'EUR', LU: 'EUR', CY: 'EUR', MT: 'EUR', HR: 'EUR',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON',
  BG: 'BGN', TR: 'TRY', RU: 'RUB', UA: 'UAH',
  AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', HK: 'HKD', TW: 'TWD', KR: 'KRW',
  SG: 'SGD', MY: 'MYR', TH: 'THB', ID: 'IDR', PH: 'PHP', VN: 'VND', IN: 'INR',
  PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', IL: 'ILS', EG: 'EGP',
  ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', MA: 'MAD', TN: 'TND',
}

let cache: { rates: Record<string, number>; fetchedAt: number } = {
  rates: FALLBACK_RATES,
  fetchedAt: 0,
}

const TTL_MS = 6 * 60 * 60 * 1000

export async function getRates(): Promise<Record<string, number>> {
  if (Date.now() - cache.fetchedAt < TTL_MS) return cache.rates
  try {
    const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD', {
      signal: AbortSignal.timeout(5000),
    })
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> }
      if (data.rates && Object.keys(data.rates).length > 5) {
        cache = { rates: { USD: 1, ...FALLBACK_RATES, ...data.rates }, fetchedAt: Date.now() }
      }
    }
  } catch {
    // Keep whatever we have; stale FX still ranks deals fine.
  }
  cache.fetchedAt = cache.fetchedAt || Date.now()
  return cache.rates
}

export function toUsdWith(rates: Record<string, number>, amount: number, currency: string): number {
  const rate = rates[currency?.toUpperCase()] ?? 1
  if (!rate || !isFinite(rate)) return amount
  return Math.round((amount / rate) * 100) / 100
}

export async function toUsd(amount: number, currency: string): Promise<number> {
  return toUsdWith(await getRates(), amount, currency)
}

export async function fromUsd(amountUsd: number, currency: string): Promise<number> {
  const rates = await getRates()
  const rate = rates[currency?.toUpperCase()] ?? 1
  return Math.round(amountUsd * rate * 100) / 100
}

export function formatMoney(amount: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale || undefined, {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(0)}`
  }
}
