import { getStore } from '@/lib/db'
import { errorResponse, json, requireClientId } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const clientId = requireClientId(req)
    const url = new URL(req.url)
    const alertId = url.searchParams.get('alertId') || undefined
    const minDealScore = url.searchParams.get('minDealScore')
    const limit = Number(url.searchParams.get('limit') || 100)

    const store = getStore()
    if (alertId) {
      const alert = await store.getAlert(alertId)
      if (!alert || alert.clientId !== clientId) return json({ error: 'Alert not found' }, { status: 404 })
    }

    const listings = await store.getListings({
      alertId,
      clientId: alertId ? undefined : clientId,
      minDealScore: minDealScore ? Number(minDealScore) : undefined,
      limit,
    })
    return json({ listings })
  } catch (err) {
    return errorResponse(err)
  }
}
