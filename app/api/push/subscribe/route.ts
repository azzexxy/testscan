import { getStore } from '@/lib/db'
import { vapidPublicKey } from '@/lib/push'
import { errorResponse, json, requireClientId } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  return json({ publicKey: vapidPublicKey(), enabled: Boolean(vapidPublicKey()) })
}

export async function POST(req: Request) {
  try {
    const clientId = requireClientId(req)
    const body = (await req.json()) as {
      endpoint?: string
      keys?: { p256dh?: string; auth?: string }
    }
    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
      return json({ error: 'Invalid push subscription' }, { status: 400 })
    }
    const store = getStore()
    await store.touchClient(clientId)
    await store.savePushSubscription({
      id: body.endpoint,
      clientId,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      createdAt: new Date().toISOString(),
    })
    return json({ ok: true })
  } catch (err) {
    return errorResponse(err)
  }
}
