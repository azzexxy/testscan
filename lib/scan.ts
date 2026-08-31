import { createHash } from 'node:crypto'
import { getRates, toUsdWith } from './currency'
import { scoreListing } from './deals'
import { getStore } from './db'
import { guessCondition, parseDevice } from './devices'
import { matchesFilters, type MatchContext } from './filters'
import { geocodePostal, regionForCountry } from './geo'
import { pushToClient } from './push'
import { sourcesFor } from './sources'
import type { Alert, Listing, RawListing, ScanStats, SearchRequest } from './types'

const DEFAULT_LIMIT = Number(process.env.SCAN_LIMIT_PER_SOURCE || 60)

function listingId(source: string, externalId: string): string {
  return `${source}:${createHash('sha1').update(externalId).digest('hex').slice(0, 24)}`
}

function normalise(source: string, raw: RawListing, rates: Record<string, number>): Listing | null {
  const title = raw.title?.trim()
  if (!title || !isFinite(raw.price) || raw.price <= 0) return null
  const currency = (raw.currency || 'USD').toUpperCase()
  return {
    id: listingId(source, raw.externalId),
    source,
    externalId: raw.externalId,
    url: raw.url,
    title,
    description: raw.description ?? null,
    price: Math.round(raw.price * 100) / 100,
    currency,
    priceUsd: toUsdWith(rates, raw.price, currency),
    shipping: raw.shipping ?? null,
    condition: raw.condition && raw.condition !== 'unknown' ? raw.condition : guessCondition(title),
    country: raw.country ?? null,
    city: raw.city ?? null,
    postalCode: raw.postalCode ?? null,
    lat: raw.lat ?? null,
    lon: raw.lon ?? null,
    imageUrl: raw.imageUrl ?? null,
    seller: raw.seller ?? null,
    postedAt: raw.postedAt ?? null,
    seenAt: new Date().toISOString(),
    device: parseDevice(title),
    dealScore: null,
    marketMedianUsd: null,
    dealReason: null,
  }
}

export interface ScanOptions {
  alertIds?: string[]
  clientId?: string
  /** Skip sending notifications — used by the "test scan" button in the UI. */
  notify?: boolean
  limitPerSource?: number
}

export interface ScanOutcome {
  stats: ScanStats
  /** Listings that matched during this run, newest first. */
  matched: Listing[]
}

export async function runScan(options: ScanOptions = {}): Promise<ScanOutcome> {
  const started = Date.now()
  const store = getStore()
  await store.init()
  const rates = await getRates()

  const all = await store.listEnabledAlerts()
  const alerts = all.filter((a) => {
    if (options.alertIds?.length) return options.alertIds.includes(a.id)
    if (options.clientId) return a.clientId === options.clientId
    return true
  })

  const stats: ScanStats = {
    alertsScanned: 0,
    sourcesQueried: 0,
    listingsFetched: 0,
    listingsNew: 0,
    matches: 0,
    notificationsSent: 0,
    errors: [],
    ms: 0,
  }
  const matchedAll: Listing[] = []

  for (const alert of alerts) {
    const matched = await scanAlert(alert, rates, stats, options)
    matchedAll.push(...matched)
    await store.markAlertScanned(alert.id, matched.length > 0)
    stats.alertsScanned++
  }

  stats.ms = Date.now() - started
  await store.recordScanRun(stats)
  return { stats, matched: matchedAll }
}

async function scanAlert(
  alert: Alert,
  rates: Record<string, number>,
  stats: ScanStats,
  options: ScanOptions,
): Promise<Listing[]> {
  const store = getStore()
  const f = alert.filters
  const countries = f.countries.length ? f.countries : ['US']
  const limit = options.limitPerSource ?? DEFAULT_LIMIT

  const fetched: Listing[] = []
  for (const country of countries) {
    const sources = sourcesFor(country, f.sources)
    const region = regionForCountry(country)
    const req: SearchRequest = {
      query: f.query,
      minPrice: f.minPrice,
      maxPrice: f.maxPrice,
      currency: f.currency || region.currency,
      conditions: f.conditions,
      country,
      postalCode: f.postalCode,
      radiusKm: f.radiusKm,
      limit,
    }

    const results = await Promise.allSettled(
      sources.map(async (source) => ({ source: source.id, listings: await source.search(req) })),
    )
    stats.sourcesQueried += sources.length

    results.forEach((result, i) => {
      if (result.status === 'rejected') {
        stats.errors.push({
          source: `${sources[i].id}@${country}`,
          error: String((result.reason as Error)?.message ?? result.reason).slice(0, 300),
        })
        return
      }
      for (const raw of result.value.listings) {
        const listing = normalise(result.value.source, raw, rates)
        if (listing) fetched.push(listing)
      }
    })
  }

  stats.listingsFetched += fetched.length
  if (!fetched.length) return []

  // Deduplicate within the batch: the same phone often appears on several sites.
  const unique = new Map<string, Listing>()
  for (const l of fetched) if (!unique.has(l.id)) unique.set(l.id, l)

  // Score before inserting so a listing is never part of its own median.
  for (const listing of unique.values()) {
    const verdict = await scoreListing(store, listing)
    listing.dealScore = verdict.dealScore
    listing.marketMedianUsd = verdict.marketMedianUsd
    listing.dealReason = verdict.dealReason
  }

  const fresh = await store.insertListings([...unique.values()])
  stats.listingsNew += fresh.length

  const ctx = await buildMatchContext(alert, rates)
  const matching = [...unique.values()].filter((l) => matchesFilters(l, f, ctx).ok)
  const newMatchIds = await store.recordMatches(alert.id, matching.map((l) => l.id))
  stats.matches += newMatchIds.length

  const newMatches = matching.filter((l) => newMatchIds.includes(l.id))
  if (options.notify !== false && newMatches.length) {
    stats.notificationsSent += await notify(alert, newMatches)
  }
  return newMatches
}

async function buildMatchContext(alert: Alert, rates: Record<string, number>): Promise<MatchContext> {
  const f = alert.filters
  const ctx: MatchContext = {
    minUsd: f.minPrice !== null ? toUsdWith(rates, f.minPrice, f.currency) : null,
    maxUsd: f.maxPrice !== null ? toUsdWith(rates, f.maxPrice, f.currency) : null,
    originLat: null,
    originLon: null,
  }
  if (f.postalCode && f.radiusKm && f.countries[0]) {
    const geo = await geocodePostal(f.countries[0], f.postalCode)
    if (geo) {
      ctx.originLat = geo.lat
      ctx.originLon = geo.lon
    }
  }
  return ctx
}

async function notify(alert: Alert, matches: Listing[]): Promise<number> {
  const store = getStore()
  const pending = await store.pendingNotifications(alert.id)
  const queue = pending.length ? pending : matches
  if (!queue.length) return 0

  const best = [...queue].sort((a, b) => (b.dealScore ?? 0) - (a.dealScore ?? 0))[0]
  const discount = best.dealScore && best.dealScore > 0 ? ` · ${Math.round(best.dealScore * 100)}% under market` : ''
  const price = `${best.currency} ${Math.round(best.price)}`

  const result = await pushToClient(alert.clientId, {
    title: queue.length === 1 ? `${price}${discount}` : `${queue.length} new matches for ${alert.name}`,
    body: queue.length === 1 ? best.title : `Best: ${best.title} — ${price}${discount}`,
    url: queue.length === 1 ? best.url : `/?alert=${alert.id}`,
    tag: `alert-${alert.id}`,
    image: best.imageUrl,
  })

  if (result.sent > 0) await store.markNotified(alert.id, queue.map((l) => l.id))
  return result.sent
}
