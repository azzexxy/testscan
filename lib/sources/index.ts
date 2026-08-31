import { craigslistSource } from './craigslist'
import { demoSource } from './demo'
import { ebaySource } from './ebay'
import { htmlSources } from './html'
import type { MarketplaceSource, SourceId } from '../types'

export const ALL_SOURCES: MarketplaceSource[] = [demoSource, ebaySource, craigslistSource, ...htmlSources]

export function getSource(id: SourceId): MarketplaceSource | undefined {
  return ALL_SOURCES.find((s) => s.id === id)
}

export function coversCountry(source: MarketplaceSource, country: string): boolean {
  return source.countries === 'global' || source.countries.includes(country.toUpperCase())
}

/** The sources that are both switched on and able to serve the given country. */
export function sourcesFor(country: string, requested: SourceId[] = []): MarketplaceSource[] {
  const pool = requested.length ? ALL_SOURCES.filter((s) => requested.includes(s.id)) : ALL_SOURCES
  return pool.filter((s) => s.configured() && coversCountry(s, country))
}

export function describeSources(country?: string) {
  return ALL_SOURCES.map((s) => ({
    id: s.id,
    name: s.name,
    countries: s.countries,
    configured: s.configured(),
    coversCountry: country ? coversCountry(s, country) : true,
    note: s.note ?? null,
  }))
}
