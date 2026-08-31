import webpush from 'web-push'
import { getStore } from './db'

export interface PushPayload {
  title: string
  body: string
  url: string
  tag?: string
  image?: string | null
}

let configured: boolean | null = null

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || null
}

function configure(): boolean {
  if (configured !== null) return configured
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey) {
    configured = false
    return false
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:alerts@example.com',
    publicKey,
    privateKey,
  )
  configured = true
  return true
}

export interface PushResult {
  sent: number
  failed: number
  removed: number
  skippedReason?: string
}

/** Sends one notification to every device the client has subscribed. */
export async function pushToClient(clientId: string, payload: PushPayload): Promise<PushResult> {
  if (!configure()) return { sent: 0, failed: 0, removed: 0, skippedReason: 'VAPID keys not configured' }

  const store = getStore()
  const subs = await store.listPushSubscriptions(clientId)
  if (!subs.length) return { sent: 0, failed: 0, removed: 0, skippedReason: 'no subscriptions' }

  let sent = 0
  let failed = 0
  let removed = 0
  const body = JSON.stringify(payload)

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 6 * 3600, urgency: 'high' },
        )
        sent++
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        // The browser has dropped the subscription; stop trying to reach it.
        if (status === 404 || status === 410) {
          await store.deletePushSubscription(sub.endpoint)
          removed++
        } else {
          failed++
        }
      }
    }),
  )

  return { sent, failed, removed }
}
