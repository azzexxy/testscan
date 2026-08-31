import { getStore } from '@/lib/db'
import { errorResponse, json, requireClientId } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    requireClientId(req)
    const body = (await req.json()) as { endpoint?: string }
    if (!body.endpoint) return json({ error: 'endpoint required' }, { status: 400 })
    await getStore().deletePushSubscription(body.endpoint)
    return json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
