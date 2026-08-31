import { getStore } from '@/lib/db'
import { regionForCountry } from '@/lib/geo'
import { CLIENT_HEADER, errorResponse, json, resolveRegion } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const clientId = req.headers.get(CLIENT_HEADER) ?? undefined
    const store = getStore()
    if (clientId) await store.touchClient(clientId)
    const region = await resolveRegion(req, clientId)
    const detected = await resolveRegion(req)
    return json({ region, detected })
  } catch (err) {
    return errorResponse(err)
  }
}

/** Saves a manual region override, or clears it to go back to IP detection. */
export async function POST(req: Request) {
  try {
    const clientId = req.headers.get(CLIENT_HEADER)
    if (!clientId) return json({ error: `Missing ${CLIENT_HEADER}` }, { status: 400 })
    const body = (await req.json()) as { country?: string; reset?: boolean; currency?: string }
    const store = getStore()

    if (body.reset) {
      const detected = await resolveRegion(req)
      await store.setClientRegion(clientId, detected)
      return json({ region: detected })
    }
    if (!body.country || !/^[A-Za-z]{2}$/.test(body.country)) {
      return json({ error: 'country must be a 2-letter ISO code' }, { status: 400 })
    }
    const region = regionForCountry(body.country, { currency: body.currency }, 'manual')
    await store.setClientRegion(clientId, region)
    return json({ region })
  } catch (err) {
    return errorResponse(err)
  }
}
