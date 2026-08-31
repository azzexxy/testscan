import { describeSources } from '@/lib/sources'
import { CLIENT_HEADER, errorResponse, json, resolveRegion } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const region = await resolveRegion(req, req.headers.get(CLIENT_HEADER) ?? undefined)
    return json({ region, sources: describeSources(region.country) })
  } catch (err) {
    return errorResponse(err)
  }
}
