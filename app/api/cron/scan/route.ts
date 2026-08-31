import { runScan } from '@/lib/scan'
import { errorResponse, json } from '@/lib/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Scans every enabled alert. Vercel Cron calls this with an Authorization
 * header built from CRON_SECRET; an external scheduler can pass the same
 * secret as `?secret=` or a Bearer token.
 */
function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return process.env.NODE_ENV !== 'production'
  const auth = req.headers.get('authorization')
  if (auth === `Bearer ${secret}`) return true
  return new URL(req.url).searchParams.get('secret') === secret
}

async function handle(req: Request) {
  try {
    if (!authorised(req)) return json({ error: 'Unauthorized' }, { status: 401 })
    const { stats } = await runScan({ notify: true })
    return json({ ok: true, stats })
  } catch (err) {
    return errorResponse(err)
  }
}

export const GET = handle
export const POST = handle
