import type { Condition, Device } from './types'

export interface ModelDef {
  /** Model key without storage, e.g. "apple:iphone-14-pro". */
  key: string
  brand: string
  model: string
  /** Regex matched against a normalised (lowercase, punctuation-stripped) title. */
  pattern: RegExp
  /** Higher wins when several models match. Longer names are more specific. */
  specificity: number
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\+/g, ' plus')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Turns "iPhone 14 Pro Max" into a regex tolerant of spacing and punctuation. */
function toPattern(name: string): RegExp {
  const body = name
    .toLowerCase()
    .split(/\s+/)
    .map((token) =>
      token
        .replace(/[+]/g, '\\+?')
        .replace(/[()]/g, '')
        .replace(/[.]/g, '\\.?')
        .replace(/[^a-z0-9\\+?.]/g, ''),
    )
    .filter(Boolean)
    .join('[\\s\\-_]*')
  return new RegExp(`(^|[^a-z0-9])${body}([^a-z0-9]|$)`, 'i')
}

function defs(brand: string, names: string[]): ModelDef[] {
  return names.map((name) => ({
    key: `${slug(brand)}:${slug(name)}`,
    brand,
    model: name,
    pattern: toPattern(name),
    specificity: name.replace(/\s+/g, '').length,
  }))
}

function series(prefix: string, numbers: (number | string)[], variants: string[]): string[] {
  const out: string[] = []
  for (const n of numbers) for (const v of variants) out.push(`${prefix} ${n}${v ? ' ' + v : ''}`)
  return out
}

const APPLE = defs('Apple', [
  ...series('iPhone', [11, 12, 13, 14, 15, 16, 17], ['', 'Mini', 'Plus', 'Pro', 'Pro Max']),
  'iPhone 16e',
  'iPhone Air',
  'iPhone XS Max',
  'iPhone XS',
  'iPhone XR',
  'iPhone X',
  'iPhone SE 2022',
  'iPhone SE 2020',
  'iPhone SE',
  'iPhone 8 Plus',
  'iPhone 8',
  'iPhone 7 Plus',
  'iPhone 7',
])

const SAMSUNG = defs('Samsung', [
  ...series('Galaxy S', [20, 21, 22, 23, 24, 25, 26], ['', 'Plus', 'Ultra', 'FE']),
  ...series('Galaxy S', [10], ['', 'Plus', 'e']),
  ...series('Galaxy Note', [10, 20], ['', 'Plus', 'Ultra']),
  ...series('Galaxy Z Fold', [3, 4, 5, 6, 7], ['']),
  ...series('Galaxy Z Flip', [3, 4, 5, 6, 7], ['']),
  ...series('Galaxy A', [14, 15, 16, 34, 35, 36, 54, 55, 56], ['']),
])

const PIXEL = defs('Google', [
  ...series('Pixel', [6, 7, 8, 9, 10], ['', 'a', 'Pro', 'Pro XL', 'Pro Fold']),
  'Pixel Fold',
  'Pixel 5',
])

const ONEPLUS = defs('OnePlus', [
  ...series('OnePlus', [9, 10, 11, 12, 13, 15], ['', 'Pro', 'T', 'R']),
  ...series('OnePlus Nord', [3, 4, 5], ['']),
  'OnePlus Nord CE',
])

const XIAOMI = defs('Xiaomi', [
  ...series('Xiaomi', [12, 13, 14, 15, 17], ['', 'Pro', 'Ultra', 'T', 'T Pro']),
  ...series('Redmi Note', [11, 12, 13, 14, 15], ['', 'Pro', 'Pro Plus']),
  ...series('Poco', ['F5', 'F6', 'F7', 'X6', 'X7'], ['', 'Pro']),
])

const OTHERS = [
  ...defs('Nothing', ['Nothing Phone 1', 'Nothing Phone 2', 'Nothing Phone 2a', 'Nothing Phone 3', 'Nothing Phone 3a']),
  ...defs('Sony', [
    ...series('Xperia', [1, 5, 10], ['III', 'IV', 'V', 'VI', 'VII']),
    'Xperia Pro-I',
  ]),
  ...defs('Motorola', [
    ...series('Motorola Edge', [30, 40, 50, 60], ['', 'Pro', 'Neo', 'Ultra']),
    ...series('Moto G', [54, 55, 84, 85], ['']),
    ...series('Motorola Razr', [40, 50, 60], ['', 'Ultra']),
  ]),
  ...defs('Oppo', [...series('Oppo Find', ['X6', 'X7', 'X8', 'X9', 'N3', 'N5'], ['', 'Pro'])]),
  ...defs('Honor', [...series('Honor', [90, 200, 400], ['', 'Pro']), 'Honor Magic 6 Pro', 'Honor Magic 7 Pro']),
  ...defs('Huawei', [...series('Huawei P', [40, 50, 60, 70], ['', 'Pro']), ...series('Huawei Mate', [40, 50, 60, 70], ['', 'Pro'])]),
  ...defs('Asus', [...series('Zenfone', [9, 10, 11, 12], ['', 'Ultra']), ...series('ROG Phone', [6, 7, 8, 9], ['', 'Pro'])]),
  ...defs('Fairphone', ['Fairphone 4', 'Fairphone 5', 'Fairphone 6']),
  ...defs('Realme', [...series('Realme GT', [5, 6, 7], ['', 'Pro'])]),
]

/** Every known model, most specific first so "14 Pro Max" beats "14 Pro" beats "14". */
export const MODELS: ModelDef[] = [...APPLE, ...SAMSUNG, ...PIXEL, ...ONEPLUS, ...XIAOMI, ...OTHERS].sort(
  (a, b) => b.specificity - a.specificity,
)

export const BRANDS: string[] = [...new Set(MODELS.map((m) => m.brand))].sort()

const STORAGE_RE = /(\d{2,4})\s*(gb|go|gig|tb)\b/gi

function parseStorage(title: string): number | null {
  let best: number | null = null
  for (const m of title.matchAll(STORAGE_RE)) {
    let gb = parseInt(m[1], 10)
    if (/tb/i.test(m[2])) gb *= 1024
    // Ignore RAM figures ("8GB RAM") and nonsense values.
    const after = title.slice(m.index! + m[0].length, m.index! + m[0].length + 6).toLowerCase()
    if (after.includes('ram')) continue
    if (![16, 32, 64, 128, 256, 512, 1024, 2048].includes(gb)) continue
    if (best === null || gb > best) best = gb
  }
  return best
}

const CONDITION_HINTS: [RegExp, Condition][] = [
  [/\b(for parts|spares? (or|\/) repairs?|defect|kapot|broken|not working|niet werkend|bastler|para piezas|onderdelen)\b/i, 'for-parts'],
  [/\b(refurb\w*|reacondicionad\w*|gereviseerd|generalüberholt|renoverad|recondition\w*)\b/i, 'refurbished'],
  [/\b(brand new|new sealed|sealed|nieuw geseald|neu ovp|nuevo precintado|unopened|nieuw in doos)\b/i, 'new'],
  [/\b(used|second hand|2nd hand|gebruikt|gebraucht|occasion|usado|begagnad)\b/i, 'used'],
]

/** Words that usually mean the listing is not a working phone you can just use. */
export const DEFAULT_EXCLUDES = [
  'case',
  'cover',
  'screen protector',
  'charger',
  'cable',
  'for parts',
  'spares or repair',
  'broken',
  'cracked',
  'icloud locked',
  'find my on',
  'replica',
  'clone',
  'dummy',
  'lcd only',
  'motherboard',
  'back glass',
]

export function guessCondition(title: string, fallback: Condition = 'unknown'): Condition {
  for (const [re, cond] of CONDITION_HINTS) if (re.test(title)) return cond
  return fallback
}

/**
 * Identifies the phone a listing is for. Returns null when nothing in the
 * catalogue matches, which keeps unrelated accessories out of price stats.
 */
export function parseDevice(title: string): Device | null {
  const normalised = title.replace(/\s+/g, ' ')
  const hit = MODELS.find((m) => m.pattern.test(normalised))
  if (!hit) return null
  const storageGb = parseStorage(normalised)
  // A model match plus explicit storage is a near-certain identification.
  const confidence = Math.min(1, 0.6 + hit.specificity / 40 + (storageGb ? 0.2 : 0))
  return {
    key: storageGb ? `${hit.key}:${storageGb}` : hit.key,
    brand: hit.brand,
    model: hit.model,
    storageGb,
    confidence: Math.round(confidence * 100) / 100,
  }
}

/** The model key without the storage suffix — used to widen a price lookup. */
export function modelKey(deviceKey: string): string {
  const parts = deviceKey.split(':')
  return parts.length > 2 ? `${parts[0]}:${parts[1]}` : deviceKey
}

export function findModel(key: string): ModelDef | undefined {
  return MODELS.find((m) => m.key === modelKey(key))
}
