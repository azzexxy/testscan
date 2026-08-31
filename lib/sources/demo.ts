import { guessCondition } from '../devices'
import type { Condition, MarketplaceSource, RawListing, SearchRequest } from '../types'

const MODELS = [
  ['Apple iPhone 13', 128, 330], ['Apple iPhone 13 Pro', 256, 520], ['Apple iPhone 14', 128, 430],
  ['Apple iPhone 14 Pro Max', 256, 720], ['Apple iPhone 15', 128, 570], ['Apple iPhone 12 mini', 64, 220],
  ['Samsung Galaxy S22', 128, 280], ['Samsung Galaxy S23 Ultra', 256, 640], ['Samsung Galaxy S24', 256, 560],
  ['Samsung Galaxy Z Flip 5', 256, 480], ['Google Pixel 7 Pro', 128, 300], ['Google Pixel 8', 128, 380],
  ['Google Pixel 9 Pro', 256, 690], ['OnePlus 11', 256, 350], ['Nothing Phone 2', 256, 330],
  ['Xiaomi 14', 256, 520], ['Sony Xperia 1 V', 256, 600], ['Fairphone 5', 256, 420],
] as const

const CONDITIONS: Condition[] = ['new', 'refurbished', 'used', 'used', 'used']
const CITIES: Record<string, [string, number, number][]> = {
  US: [['Austin', 30.27, -97.74], ['Seattle', 47.61, -122.33], ['Chicago', 41.88, -87.63]],
  GB: [['London', 51.51, -0.13], ['Manchester', 53.48, -2.24], ['Bristol', 51.45, -2.59]],
  NL: [['Amsterdam', 52.37, 4.9], ['Rotterdam', 51.92, 4.48], ['Utrecht', 52.09, 5.12]],
  DE: [['Berlin', 52.52, 13.4], ['Munich', 48.14, 11.58], ['Hamburg', 53.55, 9.99]],
}

/** Deterministic pseudo-random so a listing keeps the same price between scans. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967296
}

/**
 * Generates plausible listings, including a few genuine bargains, so the app is
 * fully usable — filters, deal scoring, notifications — before any marketplace
 * credentials exist.
 */
export const demoSource: MarketplaceSource = {
  id: 'demo',
  name: 'Demo marketplace',
  countries: 'global',
  configured: () => process.env.DISABLE_DEMO_SOURCE !== '1',
  note: 'Synthetic listings for trying the app out. Set DISABLE_DEMO_SOURCE=1 to hide it.',

  async search(req: SearchRequest): Promise<RawListing[]> {
    const q = req.query.toLowerCase().trim()
    const cities = CITIES[req.country] ?? CITIES.US
    const bucket = Math.floor(Date.now() / (30 * 60 * 1000))
    const out: RawListing[] = []

    for (const [name, storage, basePrice] of MODELS) {
      if (q && !name.toLowerCase().includes(q) && !q.split(/\s+/).every((t) => name.toLowerCase().includes(t))) {
        continue
      }
      for (let i = 0; i < 3; i++) {
        const seed = `${name}|${i}|${bucket}|${req.country}`
        const r = hash(seed)
        const condition = CONDITIONS[Math.floor(hash(seed + 'c') * CONDITIONS.length)]
        // Most listings sit near the base price; roughly one in six is a steal.
        const isDeal = hash(seed + 'd') < 0.17
        const swing = isDeal ? 0.55 + r * 0.15 : 0.85 + r * 0.35
        const conditionMul = condition === 'new' ? 1.25 : condition === 'refurbished' ? 1.05 : 1
        const price = Math.round(basePrice * swing * conditionMul)
        const [city, lat, lon] = cities[Math.floor(hash(seed + 'l') * cities.length)]
        const title = `${name} ${storage}GB${condition === 'new' ? ' - new sealed' : condition === 'refurbished' ? ' refurbished' : ''}`
        out.push({
          externalId: `${req.country}-${bucket}-${name}-${i}`.replace(/\s+/g, '-').toLowerCase(),
          url: `https://example.com/demo/${encodeURIComponent(name)}/${i}`,
          title,
          price,
          currency: req.currency,
          condition: guessCondition(title, condition),
          country: req.country,
          city,
          lat: lat + (r - 0.5) * 0.4,
          lon: lon + (r - 0.5) * 0.4,
          imageUrl: null,
          seller: `demo_seller_${Math.floor(r * 900 + 100)}`,
          postedAt: new Date(Date.now() - Math.floor(r * 36) * 3600_000).toISOString(),
        })
      }
    }
    return out.slice(0, req.limit)
  },
}
