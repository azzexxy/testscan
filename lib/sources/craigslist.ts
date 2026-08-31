import type { MarketplaceSource, RawListing, SearchRequest } from '../types'

/** A representative site per country; override with CRAIGSLIST_SITES. */
const SITES: Record<string, { sites: string[]; currency: string }> = {
  US: { sites: ['sfbay', 'newyork', 'losangeles', 'chicago', 'seattle', 'austin'], currency: 'USD' },
  CA: { sites: ['toronto', 'vancouver', 'montreal', 'calgary'], currency: 'CAD' },
  GB: { sites: ['london', 'manchester', 'birmingham'], currency: 'GBP' },
  IE: { sites: ['dublin'], currency: 'EUR' },
  NL: { sites: ['amsterdam'], currency: 'EUR' },
  DE: { sites: ['berlin', 'munich', 'frankfurt'], currency: 'EUR' },
  FR: { sites: ['paris'], currency: 'EUR' },
  ES: { sites: ['barcelona', 'madrid'], currency: 'EUR' },
  IT: { sites: ['rome', 'milan'], currency: 'EUR' },
  AU: { sites: ['sydney', 'melbourne', 'brisbane'], currency: 'AUD' },
  NZ: { sites: ['auckland'], currency: 'NZD' },
  SG: { sites: ['singapore'], currency: 'SGD' },
  JP: { sites: ['tokyo'], currency: 'JPY' },
  IN: { sites: ['delhi', 'mumbai', 'bangalore'], currency: 'INR' },
  MX: { sites: ['mexicocity'], currency: 'MXN' },
  BR: { sites: ['saopaulo'], currency: 'BRL' },
  ZA: { sites: ['capetown', 'johannesburg'], currency: 'ZAR' },
}

/** Craigslist titles end in " - $500 (neighbourhood)". */
const TITLE_RE = /^(.*?)\s*-\s*[$£€¥]\s*([\d.,]+)\s*(?:\(([^)]*)\))?\s*$/

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  return m ? decodeEntities(m[1]) : null
}

function parseFeed(xml: string, currency: string, country: string, site: string): RawListing[] {
  const out: RawListing[] = []
  for (const m of xml.matchAll(/<item[\s\S]*?<\/item>/gi)) {
    const block = m[0]
    const rawTitle = tag(block, 'title')
    const link = tag(block, 'link') || (block.match(/rdf:about="([^"]+)"/)?.[1] ?? null)
    if (!rawTitle || !link) continue

    const parsed = rawTitle.match(TITLE_RE)
    if (!parsed) continue
    const price = parseFloat(parsed[2].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'))
    if (!isFinite(price) || price <= 0) continue

    out.push({
      externalId: link.split('/').pop()?.replace('.html', '') || link,
      url: link,
      title: parsed[1].trim(),
      description: tag(block, 'description'),
      price,
      currency,
      country,
      city: parsed[3]?.trim() || site,
      postedAt: tag(block, 'dc:date'),
    })
  }
  return out
}

export const craigslistSource: MarketplaceSource = {
  id: 'craigslist',
  name: 'Craigslist',
  countries: Object.keys(SITES),
  configured: () => process.env.ENABLE_CRAIGSLIST === '1',
  note:
    'Public RSS search feeds, no key needed. Craigslist blocks many datacenter IP ranges, so this often ' +
    'works locally but not from a serverless host. Set ENABLE_CRAIGSLIST=1 to switch it on.',

  async search(req: SearchRequest): Promise<RawListing[]> {
    const conf = SITES[req.country]
    const override = process.env.CRAIGSLIST_SITES?.split(',').map((s) => s.trim()).filter(Boolean)
    const sites = override?.length ? override : conf?.sites
    if (!sites?.length) return []
    const currency = conf?.currency ?? req.currency
    const category = process.env.CRAIGSLIST_CATEGORY || 'moa'

    const perSite = Math.max(10, Math.floor(req.limit / sites.length))
    const results = await Promise.all(
      sites.slice(0, 6).map(async (site) => {
        const url = new URL(`https://${site}.craigslist.org/search/${category}`)
        url.searchParams.set('format', 'rss')
        if (req.query) url.searchParams.set('query', req.query)
        if (req.minPrice) url.searchParams.set('min_price', String(Math.round(req.minPrice)))
        if (req.maxPrice) url.searchParams.set('max_price', String(Math.round(req.maxPrice)))
        if (req.postalCode) url.searchParams.set('postal', req.postalCode)
        if (req.radiusKm) url.searchParams.set('search_distance', String(Math.round(req.radiusKm * 0.621371)))

        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhoneScout/1.0)', Accept: 'application/rss+xml, application/xml' },
          signal: AbortSignal.timeout(12_000),
        })
        if (!res.ok) throw new Error(`${site}: HTTP ${res.status}`)
        return parseFeed(await res.text(), currency, req.country, site).slice(0, perSite)
      }),
    )
    return results.flat().slice(0, req.limit)
  },
}
