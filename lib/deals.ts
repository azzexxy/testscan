import type { Store } from './db'
import type { Condition, Listing } from './types'

/** Below-median discount at which we call something a genuine bargain. */
export const GOOD_DEAL = 0.2

export interface DealVerdict {
  dealScore: number | null
  marketMedianUsd: number | null
  dealReason: string
}

/**
 * Scores a listing against what the same phone has actually been selling for.
 * The score is the fraction below the 90-day median, so 0.3 means 30% under.
 */
export async function scoreListing(
  store: Store,
  listing: Pick<Listing, 'priceUsd' | 'condition' | 'device' | 'shipping'>,
): Promise<DealVerdict> {
  if (!listing.device) {
    return { dealScore: null, marketMedianUsd: null, dealReason: 'Could not identify the phone model' }
  }
  // "unknown" condition is priced against the used market, the common case.
  const condition: Condition = listing.condition === 'unknown' ? 'used' : listing.condition
  const stat = await store.marketStat(listing.device.key, condition)
  if (!stat) {
    return {
      dealScore: null,
      marketMedianUsd: null,
      dealReason: 'Not enough price history for this model yet',
    }
  }

  const total = listing.priceUsd + (listing.shipping ?? 0)
  const score = Math.max(-1, Math.min(1, (stat.medianUsd - total) / stat.medianUsd))
  const pct = Math.round(Math.abs(score) * 100)
  const basis = stat.basis === 'exact' ? 'this exact model' : 'this model across storage sizes'
  const reason =
    score >= 0.02
      ? `${pct}% below the $${Math.round(stat.medianUsd)} median for ${basis} (${stat.sampleCount} listings)`
      : score <= -0.02
        ? `${pct}% above the $${Math.round(stat.medianUsd)} median for ${basis} (${stat.sampleCount} listings)`
        : `Right at the $${Math.round(stat.medianUsd)} median for ${basis}`

  return {
    dealScore: Math.round(score * 1000) / 1000,
    marketMedianUsd: Math.round(stat.medianUsd * 100) / 100,
    dealReason: reason,
  }
}
