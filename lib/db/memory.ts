import type { ListingQuery, MarketStat, Store } from './store'
import type { Alert, Listing, PushSubscriptionRecord, Region, ScanStats } from '../types'

const MEDIAN_WINDOW_DAYS = 90
const MIN_SAMPLES = 4

/**
 * Process-local store used when DATABASE_URL is not set. Good enough for
 * `npm run dev` and for a first look at a deployment, but every serverless
 * instance gets its own copy, so it must not be relied on in production.
 */
export function createMemoryStore(): Store {
  const clients = new Map<string, { region: Region | null }>()
  const alerts = new Map<string, Alert>()
  const listings = new Map<string, Listing>()
  const matches = new Map<string, Map<string, { matchedAt: string; notified: boolean }>>()
  const subs = new Map<string, PushSubscriptionRecord>()
  const runs: { finishedAt: string; stats: ScanStats }[] = []

  const matchesFor = (alertId: string) => {
    if (!matches.has(alertId)) matches.set(alertId, new Map())
    return matches.get(alertId)!
  }

  const median = (values: number[]) => {
    const s = [...values].sort((a, b) => a - b)
    const mid = Math.floor(s.length / 2)
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
  }

  return {
    driver: 'memory',
    async init() {},

    async touchClient(clientId, region) {
      if (!clients.has(clientId)) clients.set(clientId, { region: region ?? null })
    },
    async getClientRegion(clientId) {
      return clients.get(clientId)?.region ?? null
    },
    async setClientRegion(clientId, region) {
      clients.set(clientId, { region })
    },

    async listAlerts(clientId) {
      return [...alerts.values()]
        .filter((a) => a.clientId === clientId)
        .map((a) => ({ ...a, matchCount: matchesFor(a.id).size }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async getAlert(id) {
      const a = alerts.get(id)
      return a ? { ...a, matchCount: matchesFor(a.id).size } : null
    },
    async listEnabledAlerts() {
      return [...alerts.values()].filter((a) => a.enabled)
    },
    async saveAlert(alert) {
      alerts.set(alert.id, { ...alert })
      return (await this.getAlert(alert.id))!
    },
    async deleteAlert(id, clientId) {
      const a = alerts.get(id)
      if (!a || a.clientId !== clientId) return false
      alerts.delete(id)
      matches.delete(id)
      return true
    },
    async markAlertScanned(id, matched) {
      const a = alerts.get(id)
      if (!a) return
      a.lastScanAt = new Date().toISOString()
      if (matched) a.lastMatchAt = a.lastScanAt
    },

    async insertListings(incoming) {
      const fresh: Listing[] = []
      for (const l of incoming) {
        const existing = listings.get(l.id)
        if (existing) {
          // Keep the original sighting time, refresh price and deal verdict.
          Object.assign(existing, {
            price: l.price,
            priceUsd: l.priceUsd,
            shipping: l.shipping,
            dealScore: l.dealScore,
            marketMedianUsd: l.marketMedianUsd,
            dealReason: l.dealReason,
          })
          continue
        }
        listings.set(l.id, l)
        fresh.push(l)
      }
      return fresh
    },

    async getListings(q: ListingQuery) {
      const limit = Math.min(q.limit ?? 100, 500)
      let rows: { listing: Listing; matchedAt: string }[] = []
      if (q.alertId) {
        for (const [lid, m] of matchesFor(q.alertId)) {
          const l = listings.get(lid)
          if (l) rows.push({ listing: l, matchedAt: m.matchedAt })
        }
      } else if (q.clientId) {
        const own = [...alerts.values()].filter((a) => a.clientId === q.clientId)
        const seen = new Set<string>()
        for (const a of own) {
          for (const [lid, m] of matchesFor(a.id)) {
            if (seen.has(lid)) continue
            const l = listings.get(lid)
            if (l) {
              seen.add(lid)
              rows.push({ listing: l, matchedAt: m.matchedAt })
            }
          }
        }
      } else {
        rows = [...listings.values()].map((l) => ({ listing: l, matchedAt: l.seenAt }))
      }
      if (q.minDealScore != null) {
        rows = rows.filter((r) => (r.listing.dealScore ?? -1) >= q.minDealScore!)
      }
      return rows
        .sort((a, b) => b.matchedAt.localeCompare(a.matchedAt))
        .slice(0, limit)
        .map((r) => r.listing)
    },

    async marketStat(deviceKey, condition): Promise<MarketStat | null> {
      const cutoff = Date.now() - MEDIAN_WINDOW_DAYS * 864e5
      const all = [...listings.values()].filter(
        (l) => l.condition === condition && l.priceUsd > 0 && Date.parse(l.seenAt) >= cutoff,
      )
      const exact = all.filter((l) => l.device?.key === deviceKey).map((l) => l.priceUsd)
      if (exact.length >= MIN_SAMPLES) {
        return { medianUsd: median(exact), sampleCount: exact.length, basis: 'exact' }
      }
      const model = deviceKey.split(':').slice(0, 2).join(':')
      const wide = all.filter((l) => l.device?.key.startsWith(model)).map((l) => l.priceUsd)
      if (wide.length >= MIN_SAMPLES) {
        return { medianUsd: median(wide), sampleCount: wide.length, basis: 'model' }
      }
      return null
    },

    async recordMatches(alertId, listingIds) {
      const m = matchesFor(alertId)
      const added: string[] = []
      for (const id of listingIds) {
        if (m.has(id)) continue
        m.set(id, { matchedAt: new Date().toISOString(), notified: false })
        added.push(id)
      }
      return added
    },

    async pendingNotifications(alertId) {
      const out: Listing[] = []
      for (const [lid, m] of matchesFor(alertId)) {
        if (m.notified) continue
        const l = listings.get(lid)
        if (l) out.push(l)
      }
      return out.sort((a, b) => (b.dealScore ?? 0) - (a.dealScore ?? 0)).slice(0, 25)
    },

    async markNotified(alertId, listingIds) {
      const m = matchesFor(alertId)
      for (const id of listingIds) {
        const entry = m.get(id)
        if (entry) entry.notified = true
      }
    },

    async savePushSubscription(sub) {
      subs.set(sub.endpoint, sub)
    },
    async listPushSubscriptions(clientId) {
      return [...subs.values()].filter((s) => s.clientId === clientId)
    },
    async deletePushSubscription(endpoint) {
      subs.delete(endpoint)
    },

    async recordScanRun(stats) {
      runs.push({ finishedAt: new Date().toISOString(), stats })
      if (runs.length > 50) runs.shift()
    },
    async lastScanRun() {
      return runs[runs.length - 1] ?? null
    },
  }
}
