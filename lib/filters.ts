import { DEFAULT_EXCLUDES } from './devices'
import { haversineKm } from './geo'
import { modelKey } from './devices'
import type { AlertFilters, Listing, Region } from './types'

export function defaultFilters(region: Region): AlertFilters {
  return {
    query: 'iphone',
    brands: [],
    models: [],
    minPrice: null,
    maxPrice: null,
    currency: region.currency,
    minStorageGb: null,
    conditions: ['new', 'refurbished', 'used'],
    sources: [],
    countries: [region.country],
    postalCode: null,
    radiusKm: null,
    minDealScore: 0.15,
    excludeKeywords: [...DEFAULT_EXCLUDES],
    includeKeywords: [],
  }
}

/** Accepts a partial payload from the client and fills in every field. */
export function normaliseFilters(input: Partial<AlertFilters>, region: Region): AlertFilters {
  const base = defaultFilters(region)
  const num = (v: unknown, fallback: number | null): number | null => {
    if (v === null || v === undefined || v === '') return fallback
    const n = Number(v)
    return isFinite(n) ? n : fallback
  }
  const list = (v: unknown, fallback: string[]): string[] =>
    Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : fallback

  const minPrice = num(input.minPrice, null)
  const maxPrice = num(input.maxPrice, null)
  return {
    query: typeof input.query === 'string' ? input.query.trim().slice(0, 120) : base.query,
    brands: list(input.brands, []),
    models: list(input.models, []),
    // Swap the bounds rather than silently returning nothing.
    minPrice: minPrice !== null && maxPrice !== null ? Math.min(minPrice, maxPrice) : minPrice,
    maxPrice: minPrice !== null && maxPrice !== null ? Math.max(minPrice, maxPrice) : maxPrice,
    currency: (typeof input.currency === 'string' ? input.currency : base.currency).toUpperCase().slice(0, 3),
    minStorageGb: num(input.minStorageGb, null),
    conditions: (list(input.conditions, base.conditions) as AlertFilters['conditions']).filter((c) =>
      ['new', 'refurbished', 'used', 'for-parts', 'unknown'].includes(c),
    ),
    sources: list(input.sources, []),
    countries: list(input.countries, base.countries).map((c) => c.toUpperCase().slice(0, 2)),
    postalCode: typeof input.postalCode === 'string' && input.postalCode.trim() ? input.postalCode.trim().slice(0, 12) : null,
    radiusKm: num(input.radiusKm, null),
    minDealScore: Math.max(0, Math.min(1, num(input.minDealScore, base.minDealScore) ?? 0)),
    excludeKeywords: list(input.excludeKeywords, base.excludeKeywords).map((k) => k.toLowerCase()),
    includeKeywords: list(input.includeKeywords, []).map((k) => k.toLowerCase()),
  }
}

export interface MatchContext {
  /** Price bounds already converted to USD. */
  minUsd: number | null
  maxUsd: number | null
  /** Centre of the radius filter, when one is set and could be geocoded. */
  originLat: number | null
  originLon: number | null
}

export interface MatchResult {
  ok: boolean
  reason: string
}

export function matchesFilters(listing: Listing, f: AlertFilters, ctx: MatchContext): MatchResult {
  const haystack = `${listing.title} ${listing.description ?? ''}`.toLowerCase()

  for (const word of f.excludeKeywords) {
    if (word && haystack.includes(word)) return { ok: false, reason: `excluded by "${word}"` }
  }
  for (const word of f.includeKeywords) {
    if (word && !haystack.includes(word)) return { ok: false, reason: `missing "${word}"` }
  }

  if (ctx.minUsd !== null && listing.priceUsd < ctx.minUsd) return { ok: false, reason: 'below min price' }
  if (ctx.maxUsd !== null && listing.priceUsd > ctx.maxUsd) return { ok: false, reason: 'above max price' }

  if (f.conditions.length && !f.conditions.includes(listing.condition)) {
    // An unrecognised condition should not hide an otherwise good listing.
    if (listing.condition !== 'unknown') return { ok: false, reason: `condition ${listing.condition}` }
  }

  if (f.brands.length) {
    const brand = listing.device?.brand?.toLowerCase()
    if (!brand || !f.brands.some((b) => b.toLowerCase() === brand)) return { ok: false, reason: 'brand mismatch' }
  }

  if (f.models.length) {
    const key = listing.device ? modelKey(listing.device.key) : null
    if (!key || !f.models.some((m) => modelKey(m) === key)) return { ok: false, reason: 'model mismatch' }
  }

  if (f.minStorageGb !== null) {
    const gb = listing.device?.storageGb
    if (gb !== null && gb !== undefined && gb < f.minStorageGb) return { ok: false, reason: 'storage too small' }
  }

  if (f.countries.length && listing.country && !f.countries.includes(listing.country.toUpperCase())) {
    return { ok: false, reason: 'outside selected countries' }
  }

  if (f.radiusKm && ctx.originLat !== null && ctx.originLon !== null && listing.lat !== null && listing.lon !== null) {
    const distance = haversineKm(ctx.originLat, ctx.originLon, listing.lat, listing.lon)
    if (distance > f.radiusKm) return { ok: false, reason: `${distance}km away` }
  }

  if (f.minDealScore) {
    // A listing we cannot price-check yet is kept, so a new model still surfaces.
    if (listing.dealScore !== null && listing.dealScore < f.minDealScore) {
      return { ok: false, reason: `deal score ${(listing.dealScore * 100).toFixed(0)}%` }
    }
  }

  return { ok: true, reason: 'match' }
}
