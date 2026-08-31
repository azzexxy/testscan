export type Condition = 'new' | 'refurbished' | 'used' | 'for-parts' | 'unknown'

export type SourceId = string

/** A phone identified from a listing title, normalised so prices are comparable. */
export interface Device {
  /** Stable comparison key, e.g. "apple:iphone-14-pro:256". */
  key: string
  brand: string
  model: string
  /** Storage in GB when the listing states it. */
  storageGb: number | null
  /** 0-1 confidence that the parse is right. */
  confidence: number
}

export interface Listing {
  id: string
  source: SourceId
  externalId: string
  url: string
  title: string
  description: string | null
  price: number
  currency: string
  /** `price` converted to USD so cross-market comparisons work. */
  priceUsd: number
  shipping: number | null
  condition: Condition
  country: string | null
  city: string | null
  postalCode: string | null
  lat: number | null
  lon: number | null
  imageUrl: string | null
  seller: string | null
  postedAt: string | null
  seenAt: string
  device: Device | null
  /** 0-1. How far below the observed market median this listing sits. */
  dealScore: number | null
  /** Median USD price the score was computed against. */
  marketMedianUsd: number | null
  /** Why this listing is (or is not) a deal, in plain language. */
  dealReason: string | null
}

export interface AlertFilters {
  /** Free-text query sent to each marketplace. */
  query: string
  brands: string[]
  /** Device model keys to accept, e.g. ["apple:iphone-14-pro"]. Empty = any. */
  models: string[]
  minPrice: number | null
  maxPrice: number | null
  /** Currency the price bounds are expressed in. */
  currency: string
  minStorageGb: number | null
  conditions: Condition[]
  /** Source ids to scan. Empty = every source enabled for the region. */
  sources: SourceId[]
  /** ISO-3166 alpha-2 codes. Empty = the client's region. */
  countries: string[]
  postalCode: string | null
  radiusKm: number | null
  /** Only notify when the listing is at least this far under market (0-1). */
  minDealScore: number | null
  /** Title words that disqualify a listing. */
  excludeKeywords: string[]
  /** Title words that must all appear. */
  includeKeywords: string[]
}

export interface Alert {
  id: string
  clientId: string
  name: string
  enabled: boolean
  filters: AlertFilters
  createdAt: string
  lastScanAt: string | null
  lastMatchAt: string | null
  matchCount: number
}

export interface Region {
  country: string
  countryName: string
  city: string | null
  lat: number | null
  lon: number | null
  currency: string
  /** 'km' or 'mi' — display only, everything is stored in km. */
  distanceUnit: 'km' | 'mi'
  /** How the region was determined. */
  source: 'ip' | 'manual' | 'default'
}

export interface PushSubscriptionRecord {
  id: string
  clientId: string
  endpoint: string
  p256dh: string
  auth: string
  createdAt: string
}

/** What a source adapter is handed when it runs. */
export interface SearchRequest {
  query: string
  minPrice: number | null
  maxPrice: number | null
  currency: string
  conditions: Condition[]
  country: string
  postalCode: string | null
  radiusKm: number | null
  limit: number
}

export interface SourceResult {
  source: SourceId
  listings: RawListing[]
  error: string | null
  /** Milliseconds the adapter took. */
  ms: number
}

/** What an adapter returns before normalisation. */
export interface RawListing {
  externalId: string
  url: string
  title: string
  description?: string | null
  price: number
  currency: string
  shipping?: number | null
  condition?: Condition
  country?: string | null
  city?: string | null
  postalCode?: string | null
  lat?: number | null
  lon?: number | null
  imageUrl?: string | null
  seller?: string | null
  postedAt?: string | null
}

export interface MarketplaceSource {
  id: SourceId
  name: string
  /** ISO-3166 alpha-2 codes this source covers, or 'global'. */
  countries: string[] | 'global'
  /** Whether the source needs credentials that are not configured. */
  configured: () => boolean
  /** Human-readable note shown in the UI (credentials needed, ToS caveats). */
  note?: string
  search: (req: SearchRequest) => Promise<RawListing[]>
}

export interface ScanStats {
  alertsScanned: number
  sourcesQueried: number
  listingsFetched: number
  listingsNew: number
  matches: number
  notificationsSent: number
  errors: { source: string; error: string }[]
  ms: number
}
