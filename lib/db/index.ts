import { createMemoryStore } from './memory'
import { createPgStore } from './pg'
import type { Store } from './store'

let store: Store | null = null

/**
 * Postgres when DATABASE_URL is present, otherwise an in-process store so the
 * app boots with no configuration at all.
 */
export function getStore(): Store {
  if (store) return store
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
  store = url ? createPgStore(url) : createMemoryStore()
  return store
}

export type { Store, ListingQuery, MarketStat } from './store'
