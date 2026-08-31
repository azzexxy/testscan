import postgres from 'postgres'
import { SCHEMA_SQL } from './schema'
import type { ListingQuery, MarketStat, Store } from './store'
import type { Alert, Listing, PushSubscriptionRecord, Region, ScanStats } from '../types'

const MEDIAN_WINDOW_DAYS = 90
const MIN_SAMPLES = 4

function iso(v: unknown): string | null {
  if (!v) return null
  return v instanceof Date ? v.toISOString() : String(v)
}

function rowToAlert(r: Record<string, unknown>): Alert {
  return {
    id: r.id as string,
    clientId: r.client_id as string,
    name: r.name as string,
    enabled: r.enabled as boolean,
    filters: r.filters as Alert['filters'],
    createdAt: iso(r.created_at)!,
    lastScanAt: iso(r.last_scan_at),
    lastMatchAt: iso(r.last_match_at),
    matchCount: Number(r.match_count ?? 0),
  }
}

function rowToListing(r: Record<string, unknown>): Listing {
  return {
    id: r.id as string,
    source: r.source as string,
    externalId: r.external_id as string,
    url: r.url as string,
    title: r.title as string,
    description: (r.description as string) ?? null,
    price: Number(r.price),
    currency: r.currency as string,
    priceUsd: Number(r.price_usd),
    shipping: r.shipping === null || r.shipping === undefined ? null : Number(r.shipping),
    condition: r.condition as Listing['condition'],
    country: (r.country as string) ?? null,
    city: (r.city as string) ?? null,
    postalCode: (r.postal_code as string) ?? null,
    lat: r.lat === null || r.lat === undefined ? null : Number(r.lat),
    lon: r.lon === null || r.lon === undefined ? null : Number(r.lon),
    imageUrl: (r.image_url as string) ?? null,
    seller: (r.seller as string) ?? null,
    postedAt: iso(r.posted_at),
    seenAt: iso(r.seen_at)!,
    device: (r.device as Listing['device']) ?? null,
    dealScore: r.deal_score === null || r.deal_score === undefined ? null : Number(r.deal_score),
    marketMedianUsd:
      r.market_median_usd === null || r.market_median_usd === undefined
        ? null
        : Number(r.market_median_usd),
    dealReason: (r.deal_reason as string) ?? null,
  }
}

export function createPgStore(connectionString: string): Store {
  const sql = postgres(connectionString, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 15,
    // Poolers such as Neon's or PgBouncer reject prepared statements.
    prepare: false,
    ssl: connectionString.includes('sslmode=disable') ? false : 'require',
    onnotice: () => {},
  })

  let initPromise: Promise<void> | null = null

  const store: Store = {
    driver: 'postgres',

    init() {
      if (!initPromise) initPromise = sql.unsafe(SCHEMA_SQL).then(() => undefined)
      return initPromise
    },

    async touchClient(clientId, region) {
      await store.init()
      await sql`
        insert into clients (id, region) values (${clientId}, ${region ? sql.json(region as never) : null})
        on conflict (id) do update set seen_at = now()
      `
    },

    async getClientRegion(clientId) {
      await store.init()
      const rows = await sql`select region from clients where id = ${clientId}`
      return (rows[0]?.region as Region) ?? null
    },

    async setClientRegion(clientId, region) {
      await store.init()
      await sql`
        insert into clients (id, region) values (${clientId}, ${sql.json(region as never)})
        on conflict (id) do update set region = excluded.region, seen_at = now()
      `
    },

    async listAlerts(clientId) {
      await store.init()
      const rows = await sql`
        select a.*, (select count(*) from alert_matches m where m.alert_id = a.id) as match_count
        from alerts a where a.client_id = ${clientId} order by a.created_at desc
      `
      return rows.map((r) => rowToAlert(r as Record<string, unknown>))
    },

    async getAlert(id) {
      await store.init()
      const rows = await sql`
        select a.*, (select count(*) from alert_matches m where m.alert_id = a.id) as match_count
        from alerts a where a.id = ${id}
      `
      return rows[0] ? rowToAlert(rows[0] as Record<string, unknown>) : null
    },

    async listEnabledAlerts() {
      await store.init()
      const rows = await sql`
        select a.*, 0 as match_count from alerts a where a.enabled = true order by a.last_scan_at asc nulls first
      `
      return rows.map((r) => rowToAlert(r as Record<string, unknown>))
    },

    async saveAlert(alert) {
      await store.init()
      await sql`
        insert into alerts (id, client_id, name, enabled, filters, created_at)
        values (${alert.id}, ${alert.clientId}, ${alert.name}, ${alert.enabled}, ${sql.json(alert.filters as never)}, ${alert.createdAt})
        on conflict (id) do update set
          name = excluded.name, enabled = excluded.enabled, filters = excluded.filters
      `
      return (await store.getAlert(alert.id))!
    },

    async deleteAlert(id, clientId) {
      await store.init()
      const rows = await sql`delete from alerts where id = ${id} and client_id = ${clientId} returning id`
      if (rows.length) await sql`delete from alert_matches where alert_id = ${id}`
      return rows.length > 0
    },

    async markAlertScanned(id, matched) {
      await store.init()
      await sql`
        update alerts set last_scan_at = now(), last_match_at = ${matched ? sql`now()` : sql`last_match_at`}
        where id = ${id}
      `
    },

    async insertListings(listings) {
      await store.init()
      if (!listings.length) return []
      const rows = listings.map((l) => ({
        id: l.id, source: l.source, external_id: l.externalId, url: l.url, title: l.title,
        description: l.description, price: l.price, currency: l.currency, price_usd: l.priceUsd,
        shipping: l.shipping, condition: l.condition, country: l.country, city: l.city,
        postal_code: l.postalCode, lat: l.lat, lon: l.lon, image_url: l.imageUrl, seller: l.seller,
        posted_at: l.postedAt, seen_at: l.seenAt, device_key: l.device?.key ?? null,
        device: l.device ? JSON.stringify(l.device) : null, deal_score: l.dealScore,
        market_median_usd: l.marketMedianUsd, deal_reason: l.dealReason,
      }))
      // Refresh price and deal verdict on listings we have seen before: a seller
      // may have dropped the price, and the market median moves as we learn more.
      // `xmax = 0` marks the rows this statement actually inserted.
      const written = await sql`
        insert into listings ${sql(rows as never[])}
        on conflict (id) do update set
          price = excluded.price,
          price_usd = excluded.price_usd,
          shipping = excluded.shipping,
          deal_score = excluded.deal_score,
          market_median_usd = excluded.market_median_usd,
          deal_reason = excluded.deal_reason
        returning id, (xmax = 0) as inserted
      `
      const freshIds = new Set(written.filter((r) => r.inserted).map((r) => r.id as string))
      return listings.filter((l) => freshIds.has(l.id))
    },

    async getListings(q: ListingQuery) {
      await store.init()
      const limit = Math.min(q.limit ?? 100, 500)
      const rows = q.alertId
        ? await sql`
            select l.* from listings l
            join alert_matches m on m.listing_id = l.id
            where m.alert_id = ${q.alertId}
              and (${q.minDealScore ?? null}::float is null or l.deal_score >= ${q.minDealScore ?? null})
            order by m.matched_at desc limit ${limit}
          `
        : q.clientId
          ? await sql`
              select distinct l.*, m.matched_at from listings l
              join alert_matches m on m.listing_id = l.id
              join alerts a on a.id = m.alert_id
              where a.client_id = ${q.clientId}
                and (${q.minDealScore ?? null}::float is null or l.deal_score >= ${q.minDealScore ?? null})
              order by m.matched_at desc limit ${limit}
            `
          : await sql`select l.* from listings l order by l.seen_at desc limit ${limit}`
      return rows.map((r) => rowToListing(r as Record<string, unknown>))
    },

    async marketStat(deviceKey, condition): Promise<MarketStat | null> {
      await store.init()
      const since = new Date(Date.now() - MEDIAN_WINDOW_DAYS * 864e5).toISOString()
      const exact = await sql`
        select percentile_cont(0.5) within group (order by price_usd) as median, count(*) as n
        from listings
        where device_key = ${deviceKey} and condition = ${condition} and seen_at >= ${since} and price_usd > 0
      `
      if (Number(exact[0]?.n ?? 0) >= MIN_SAMPLES) {
        return { medianUsd: Number(exact[0].median), sampleCount: Number(exact[0].n), basis: 'exact' }
      }
      // Fall back to the model without its storage variant, which still gives a
      // usable reference point for a device we have barely seen.
      const model = deviceKey.split(':').slice(0, 2).join(':')
      const wide = await sql`
        select percentile_cont(0.5) within group (order by price_usd) as median, count(*) as n
        from listings
        where device_key like ${model + '%'} and condition = ${condition} and seen_at >= ${since} and price_usd > 0
      `
      if (Number(wide[0]?.n ?? 0) >= MIN_SAMPLES) {
        return { medianUsd: Number(wide[0].median), sampleCount: Number(wide[0].n), basis: 'model' }
      }
      return null
    },

    async recordMatches(alertId, listingIds) {
      await store.init()
      if (!listingIds.length) return []
      const rows = await sql`
        insert into alert_matches ${sql(listingIds.map((id) => ({ alert_id: alertId, listing_id: id })) as never[])}
        on conflict (alert_id, listing_id) do nothing
        returning listing_id
      `
      return rows.map((r) => r.listing_id as string)
    },

    async pendingNotifications(alertId) {
      await store.init()
      const rows = await sql`
        select l.* from listings l join alert_matches m on m.listing_id = l.id
        where m.alert_id = ${alertId} and m.notified = false
        order by l.deal_score desc nulls last, l.price_usd asc limit 25
      `
      return rows.map((r) => rowToListing(r as Record<string, unknown>))
    },

    async markNotified(alertId, listingIds) {
      await store.init()
      if (!listingIds.length) return
      await sql`
        update alert_matches set notified = true
        where alert_id = ${alertId} and listing_id in ${sql(listingIds)}
      `
    },

    async savePushSubscription(sub) {
      await store.init()
      await sql`
        insert into push_subscriptions (endpoint, client_id, p256dh, auth)
        values (${sub.endpoint}, ${sub.clientId}, ${sub.p256dh}, ${sub.auth})
        on conflict (endpoint) do update set client_id = excluded.client_id,
          p256dh = excluded.p256dh, auth = excluded.auth, failures = 0
      `
    },

    async listPushSubscriptions(clientId) {
      await store.init()
      const rows = await sql`select * from push_subscriptions where client_id = ${clientId}`
      return rows.map((r) => ({
        id: r.endpoint as string,
        clientId: r.client_id as string,
        endpoint: r.endpoint as string,
        p256dh: r.p256dh as string,
        auth: r.auth as string,
        createdAt: iso(r.created_at)!,
      })) as PushSubscriptionRecord[]
    },

    async deletePushSubscription(endpoint) {
      await store.init()
      await sql`delete from push_subscriptions where endpoint = ${endpoint}`
    },

    async recordScanRun(stats: ScanStats) {
      await store.init()
      await sql`
        insert into scan_runs (started_at, finished_at, stats)
        values (${new Date(Date.now() - stats.ms).toISOString()}, now(), ${sql.json(stats as never)})
      `
    },

    async lastScanRun() {
      await store.init()
      const rows = await sql`select finished_at, stats from scan_runs order by id desc limit 1`
      if (!rows[0]) return null
      return { finishedAt: iso(rows[0].finished_at)!, stats: rows[0].stats as ScanStats }
    },
  }

  return store
}
