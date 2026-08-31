import { runScan } from '@/lib/scan'
import { errorResponse, json, requireClientId } from '@/lib/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Manual "scan now" from the UI. Only touches the caller's own alerts. */
export async function POST(req: Request) {
  try {
    const clientId = requireClientId(req)
    const body = (await req.json().catch(() => ({}))) as { alertId?: string; notify?: boolean }
    const { stats, matched } = await runScan({
      clientId,
      alertIds: body.alertId ? [body.alertId] : undefined,
      notify: body.notify !== false,
    })
    return json({ stats, matched })
  } catch (err) {
    return errorResponse(err)
  }
}
