import { getStore } from '@/lib/db'
import { describeSources } from '@/lib/sources'
import { vapidPublicKey } from '@/lib/push'
import { CLIENT_HEADER, errorResponse, json, resolveRegion } from '@/lib/server'

export const dynamic = 'force-dynamic'

/** Powers the setup checklist on the settings page. */
export async function GET(req: Request) {
  try {
    const store = getStore()
    await store.init()
    const region = await resolveRegion(req, req.headers.get(CLIENT_HEADER) ?? undefined)
    const sources = describeSources(region.country)
    return json({
      storage: store.driver,
      persistent: store.driver === 'postgres',
      push: Boolean(vapidPublicKey()),
      cronSecret: Boolean(process.env.CRON_SECRET),
      region,
      sourcesReady: sources.filter((s) => s.configured && s.coversCountry).map((s) => s.id),
      lastScan: await store.lastScanRun(),
    })
  } catch (err) {
    return errorResponse(err)
  }
}
