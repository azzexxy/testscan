import { COUNTRY_CURRENCY } from './currency'
import type { Region } from './types'

const MILE_COUNTRIES = new Set(['US', 'GB', 'LR', 'MM'])

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) || code
  } catch {
    return code
  }
}

export function regionForCountry(
  country: string,
  extra: Partial<Region> = {},
  source: Region['source'] = 'default',
): Region {
  const code = (country || 'US').toUpperCase()
  return {
    country: code,
    countryName: countryName(code),
    city: extra.city ?? null,
    lat: extra.lat ?? null,
    lon: extra.lon ?? null,
    currency: extra.currency ?? COUNTRY_CURRENCY[code] ?? 'USD',
    distanceUnit: MILE_COUNTRIES.has(code) ? 'mi' : 'km',
    source,
  }
}

/**
 * Works out where the request came from using edge-injected geo headers.
 * Vercel sets these on every request; other proxies set the Cloudflare ones.
 */
export function detectRegion(headers: Headers): Region {
  const get = (k: string) => headers.get(k) || ''
  const country = get('x-vercel-ip-country') || get('cf-ipcountry') || get('x-country-code')
  if (!country || country === 'XX') return regionForCountry('US', {}, 'default')

  const rawCity = get('x-vercel-ip-city') || get('cf-ipcity')
  const lat = parseFloat(get('x-vercel-ip-latitude') || get('cf-iplatitude'))
  const lon = parseFloat(get('x-vercel-ip-longitude') || get('cf-iplongitude'))
  return regionForCountry(
    country,
    {
      // Vercel percent-encodes city names with non-ASCII characters.
      city: rawCity ? safeDecode(rawCity) : null,
      lat: isFinite(lat) ? lat : null,
      lon: isFinite(lon) ? lon : null,
    },
    'ip',
  )
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function haversineKm(
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
): number {
  const R = 6371
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLon = ((bLon - aLon) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(s)) * 10) / 10
}

export const kmToMi = (km: number) => Math.round(km * 0.621371 * 10) / 10

const geocodeCache = new Map<string, { lat: number; lon: number; place: string } | null>()

/**
 * Resolves a postal code to coordinates so we can apply a radius filter to
 * sources that only return a place name. Uses the free Zippopotam service and
 * caches misses too, so an unsupported country is only asked about once.
 */
export async function geocodePostal(
  country: string,
  postalCode: string,
): Promise<{ lat: number; lon: number; place: string } | null> {
  const key = `${country.toUpperCase()}/${postalCode.trim()}`
  if (geocodeCache.has(key)) return geocodeCache.get(key)!
  try {
    const res = await fetch(`https://api.zippopotam.us/${key}`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) {
      geocodeCache.set(key, null)
      return null
    }
    const data = (await res.json()) as { places?: { latitude: string; longitude: string; 'place name': string }[] }
    const p = data.places?.[0]
    if (!p) {
      geocodeCache.set(key, null)
      return null
    }
    const out = { lat: parseFloat(p.latitude), lon: parseFloat(p.longitude), place: p['place name'] }
    geocodeCache.set(key, out)
    return out
  } catch {
    geocodeCache.set(key, null)
    return null
  }
}
