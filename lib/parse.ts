/**
 * Reads a price out of free-form marketplace text, coping with both
 * "1.234,56" (most of Europe) and "1,234.56" (US/UK) grouping.
 */
export function parsePrice(text: string | null | undefined): number | null {
  if (!text) return null
  const cleaned = text.replace(/\s| /g, '')
  const m = cleaned.match(/(\d[\d.,]*)/)
  if (!m) return null
  let n = m[1]

  const lastComma = n.lastIndexOf(',')
  const lastDot = n.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // Whichever separator comes last is the decimal point.
    const decimal = lastComma > lastDot ? ',' : '.'
    const group = decimal === ',' ? '.' : ','
    n = n.split(group).join('').replace(decimal, '.')
  } else if (lastComma > -1) {
    n = n.length - lastComma === 4 ? n.replace(/,/g, '') : n.replace(',', '.')
  } else if (lastDot > -1) {
    if (n.length - lastDot === 4) n = n.replace(/\./g, '')
  }

  const value = parseFloat(n)
  return isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null
}

const SYMBOL_CURRENCY: [RegExp, string][] = [
  [/€/, 'EUR'], [/£/, 'GBP'], [/\$/, 'USD'], [/¥/, 'JPY'], [/₹/, 'INR'],
  [/zł/i, 'PLN'], [/kr/i, 'SEK'], [/CHF/i, 'CHF'], [/R\$/, 'BRL'],
]

export function detectCurrency(text: string | null | undefined, fallback: string): string {
  if (!text) return fallback
  for (const [re, code] of SYMBOL_CURRENCY) if (re.test(text)) return code
  const iso = text.match(/\b([A-Z]{3})\b/)
  return iso ? iso[1] : fallback
}

export function absoluteUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null
  try {
    return new URL(href, base).toString()
  } catch {
    return null
  }
}
