import * as cheerio from 'cheerio'
import profiles from './profiles.json'
import { absoluteUrl, detectCurrency, parsePrice } from '../parse'
import type { MarketplaceSource, RawListing, SearchRequest } from '../types'

export interface HtmlProfile {
  id: string
  name: string
  countries: string[]
  currency: string
  baseUrl: string
  /** Supports {query} {min} {max} {minCents} {maxCents} {postal} {radiusKm} {radiusMi}. */
  searchUrl: string
  strategy: 'jsonld' | 'selectors'
  item?: string
  title?: string
  price?: string
  link?: string
  image?: string
  location?: string
  headers?: Record<string, string>
}

function buildUrl(profile: HtmlProfile, req: SearchRequest): string {
  const subs: Record<string, string> = {
    query: encodeURIComponent(req.query),
    min: req.minPrice ? String(Math.round(req.minPrice)) : '',
    max: req.maxPrice ? String(Math.round(req.maxPrice)) : '',
    minCents: req.minPrice ? String(Math.round(req.minPrice * 100)) : '',
    maxCents: req.maxPrice ? String(Math.round(req.maxPrice * 100)) : '',
    postal: req.postalCode ?? '',
    radiusKm: req.radiusKm ? String(Math.round(req.radiusKm)) : '',
    radiusMi: req.radiusKm ? String(Math.round(req.radiusKm * 0.621371)) : '',
  }
  return profile.searchUrl.replace(/\{(\w+)\}/g, (_, k: string) => subs[k] ?? '')
}

/** Many marketplaces publish their result list as schema.org JSON-LD. */
function fromJsonLd($: cheerio.CheerioAPI, profile: HtmlProfile): RawListing[] {
  const out: RawListing[] = []
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown
    try {
      data = JSON.parse($(el).text())
    } catch {
      return
    }
    const nodes = Array.isArray(data) ? data : [data]
    for (const node of nodes) {
      const items = (node as { itemListElement?: unknown[] })?.itemListElement
      if (!Array.isArray(items)) continue
      for (const entry of items) {
        const product = ((entry as { item?: unknown }).item ?? entry) as Record<string, unknown>
        const offers = (Array.isArray(product.offers) ? product.offers[0] : product.offers) as
          | Record<string, unknown>
          | undefined
        const price = parsePrice(String(offers?.price ?? offers?.lowPrice ?? ''))
        const url = absoluteUrl(String(product.url ?? offers?.url ?? ''), profile.baseUrl)
        const title = String(product.name ?? '').trim()
        if (!price || !url || !title) continue
        out.push({
          externalId: url,
          url,
          title,
          price,
          currency: String(offers?.priceCurrency ?? profile.currency),
          imageUrl: typeof product.image === 'string' ? product.image : null,
        })
      }
    }
  })
  return out
}

function fromSelectors($: cheerio.CheerioAPI, profile: HtmlProfile): RawListing[] {
  if (!profile.item) return []
  const out: RawListing[] = []
  $(profile.item).each((_, el) => {
    const node = $(el)
    const pick = (sel?: string) => (sel ? node.find(sel).first() : node)
    const title = pick(profile.title).text().trim()
    const priceText = pick(profile.price).text().trim()
    const price = parsePrice(priceText)
    const href = pick(profile.link).attr('href') ?? node.attr('href')
    const url = absoluteUrl(href, profile.baseUrl)
    if (!title || !price || !url) return
    const img = pick(profile.image)
    out.push({
      externalId: url,
      url,
      title,
      price,
      currency: detectCurrency(priceText, profile.currency),
      city: profile.location ? pick(profile.location).text().trim().split('\n')[0] || null : null,
      imageUrl: absoluteUrl(img.attr('src') || img.attr('data-src') || img.attr('srcset')?.split(' ')[0], profile.baseUrl),
    })
  })
  return out
}

function loadProfiles(): HtmlProfile[] {
  const base = profiles as HtmlProfile[]
  const extraRaw = process.env.HTML_SOURCES
  if (!extraRaw) return base
  try {
    const extra = JSON.parse(extraRaw) as HtmlProfile[]
    const byId = new Map(base.map((p) => [p.id, p]))
    for (const p of extra) byId.set(p.id, { ...byId.get(p.id), ...p })
    return [...byId.values()]
  } catch {
    return base
  }
}

function enabledIds(): Set<string> | 'all' | 'none' {
  const raw = (process.env.ENABLE_HTML_SOURCES ?? '').trim()
  if (!raw || raw === '0') return 'none'
  if (raw === '1' || raw === 'all') return 'all'
  return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))
}

function toSource(profile: HtmlProfile): MarketplaceSource {
  return {
    id: profile.id,
    name: profile.name,
    countries: profile.countries,
    configured: () => {
      const enabled = enabledIds()
      return enabled === 'all' || (enabled !== 'none' && enabled.has(profile.id))
    },
    note:
      'HTML scraper. Off by default: enable it only if scraping this site is allowed for you, and expect ' +
      'the selectors in lib/sources/profiles.json to need updating when the site changes.',

    async search(req: SearchRequest): Promise<RawListing[]> {
      const res = await fetch(buildUrl(profile, req), {
        headers: {
          'User-Agent':
            process.env.SCRAPER_USER_AGENT ||
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          'Accept-Language': 'en,*;q=0.5',
          Accept: 'text/html,application/xhtml+xml',
          ...profile.headers,
        },
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const $ = cheerio.load(await res.text())
      const listings = profile.strategy === 'jsonld' ? fromJsonLd($, profile) : fromSelectors($, profile)
      if (!listings.length) {
        throw new Error('no results parsed — the site layout probably changed, check the profile selectors')
      }
      return listings.slice(0, req.limit)
    },
  }
}

export const htmlSources: MarketplaceSource[] = loadProfiles().map(toSource)
