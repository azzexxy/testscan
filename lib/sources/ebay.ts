import { getRates, toUsdWith } from '../currency'
import type { Condition, MarketplaceSource, RawListing, SearchRequest } from '../types'

/** Country -> eBay marketplace id and the currency that marketplace prices in. */
const MARKETPLACES: Record<string, { id: string; currency: string }> = {
  US: { id: 'EBAY_US', currency: 'USD' }, CA: { id: 'EBAY_CA', currency: 'CAD' },
  GB: { id: 'EBAY_GB', currency: 'GBP' }, IE: { id: 'EBAY_IE', currency: 'EUR' },
  DE: { id: 'EBAY_DE', currency: 'EUR' }, AT: { id: 'EBAY_AT', currency: 'EUR' },
  CH: { id: 'EBAY_CH', currency: 'CHF' }, FR: { id: 'EBAY_FR', currency: 'EUR' },
  NL: { id: 'EBAY_NL', currency: 'EUR' }, BE: { id: 'EBAY_BE', currency: 'EUR' },
  IT: { id: 'EBAY_IT', currency: 'EUR' }, ES: { id: 'EBAY_ES', currency: 'EUR' },
  PL: { id: 'EBAY_PL', currency: 'PLN' }, AU: { id: 'EBAY_AU', currency: 'AUD' },
  HK: { id: 'EBAY_HK', currency: 'HKD' }, SG: { id: 'EBAY_SG', currency: 'SGD' },
  MY: { id: 'EBAY_MY', currency: 'MYR' }, PH: { id: 'EBAY_PH', currency: 'PHP' },
  TW: { id: 'EBAY_TW', currency: 'TWD' },
}

/** eBay condition ids, grouped onto our own condition vocabulary. */
const CONDITION_IDS: Record<Condition, string[]> = {
  new: ['1000', '1500'],
  refurbished: ['2000', '2010', '2020', '2030', '2500'],
  used: ['3000', '4000', '5000', '6000'],
  'for-parts': ['7000'],
  unknown: [],
}

const CONDITION_FROM_ID: Record<string, Condition> = {}
for (const [cond, ids] of Object.entries(CONDITION_IDS)) {
  for (const id of ids) CONDITION_FROM_ID[id] = cond as Condition
}

/** Cell Phones & Smartphones. Keeps cases and cables out of the results. */
const CATEGORY_ID = '9355'

let token: { value: string; expiresAt: number } | null = null

async function getToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value
  const id = process.env.EBAY_CLIENT_ID!
  const secret = process.env.EBAY_CLIENT_SECRET!
  const host = process.env.EBAY_ENV === 'sandbox' ? 'api.sandbox.ebay.com' : 'api.ebay.com'
  const res = await fetch(`https://${host}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`eBay auth failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
  const data = (await res.json()) as { access_token: string; expires_in: number }
  token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
  return token.value
}

interface EbayItem {
  itemId: string
  title: string
  itemWebUrl: string
  price?: { value: string; currency: string }
  shippingOptions?: { shippingCost?: { value: string; currency: string } }[]
  conditionId?: string
  condition?: string
  image?: { imageUrl: string }
  itemLocation?: { city?: string; postalCode?: string; country?: string }
  seller?: { username?: string }
  itemCreationDate?: string
}

export const ebaySource: MarketplaceSource = {
  id: 'ebay',
  name: 'eBay',
  countries: Object.keys(MARKETPLACES),
  configured: () => Boolean(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET),
  note: 'Needs free eBay developer keys (EBAY_CLIENT_ID / EBAY_CLIENT_SECRET). Covers 19 country sites.',

  async search(req: SearchRequest): Promise<RawListing[]> {
    const market = MARKETPLACES[req.country]
    if (!market) return []

    const rates = await getRates()
    // eBay filters in the marketplace's own currency, so convert our bounds.
    const convert = (amount: number | null) => {
      if (amount === null) return null
      const usd = toUsdWith(rates, amount, req.currency)
      const rate = rates[market.currency] ?? 1
      return Math.round(usd * rate)
    }
    const min = convert(req.minPrice)
    const max = convert(req.maxPrice)

    const filters: string[] = ['buyingOptions:{FIXED_PRICE|AUCTION}']
    if (min !== null || max !== null) {
      filters.push(`price:[${min ?? ''}..${max ?? ''}]`, `priceCurrency:${market.currency}`)
    }
    const condIds = req.conditions.flatMap((c) => CONDITION_IDS[c] ?? [])
    if (condIds.length && req.conditions.length < 4) filters.push(`conditionIds:{${condIds.join('|')}}`)

    const url = new URL(
      `https://${process.env.EBAY_ENV === 'sandbox' ? 'api.sandbox.ebay.com' : 'api.ebay.com'}/buy/browse/v1/item_summary/search`,
    )
    url.searchParams.set('q', req.query || 'smartphone')
    url.searchParams.set('category_ids', CATEGORY_ID)
    url.searchParams.set('limit', String(Math.min(req.limit, 200)))
    url.searchParams.set('sort', 'newlyListed')
    url.searchParams.set('filter', filters.join(','))

    const headers: Record<string, string> = {
      Authorization: `Bearer ${await getToken()}`,
      'X-EBAY-C-MARKETPLACE-ID': market.id,
      Accept: 'application/json',
    }
    if (req.postalCode) {
      headers['X-EBAY-C-ENDUSERCTX'] = `contextualLocation=country%3D${req.country}%2Czip%3D${encodeURIComponent(req.postalCode)}`
    }

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error(`eBay search failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
    const data = (await res.json()) as { itemSummaries?: EbayItem[] }

    return (data.itemSummaries ?? []).flatMap((item): RawListing[] => {
      const price = parseFloat(item.price?.value ?? '')
      if (!isFinite(price) || price <= 0) return []
      const shipping = parseFloat(item.shippingOptions?.[0]?.shippingCost?.value ?? '')
      return [
        {
          externalId: item.itemId,
          url: item.itemWebUrl,
          title: item.title,
          price,
          currency: item.price?.currency ?? market.currency,
          shipping: isFinite(shipping) ? shipping : null,
          condition: CONDITION_FROM_ID[item.conditionId ?? ''] ?? 'unknown',
          country: item.itemLocation?.country ?? req.country,
          city: item.itemLocation?.city ?? null,
          postalCode: item.itemLocation?.postalCode ?? null,
          imageUrl: item.image?.imageUrl ?? null,
          seller: item.seller?.username ?? null,
          postedAt: item.itemCreationDate ?? null,
        },
      ]
    })
  },
}
