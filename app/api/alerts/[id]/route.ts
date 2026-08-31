import { getStore } from '@/lib/db'
import { normaliseFilters } from '@/lib/filters'
import { errorResponse, json, requireClientId, resolveRegion } from '@/lib/server'
import type { Alert } from '@/lib/types'

export const dynamic = 'force-dynamic'

async function owned(req: Request, id: string): Promise<{ clientId: string; alert: Alert } | Response> {
  const clientId = requireClientId(req)
  const alert = await getStore().getAlert(id)
  if (!alert || alert.clientId !== clientId) return json({ error: 'Alert not found' }, { status: 404 })
  return { clientId, alert }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const result = await owned(req, (await params).id)
    if (result instanceof Response) return result
    return json({ alert: result.alert })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const result = await owned(req, (await params).id)
    if (result instanceof Response) return result
    const { alert, clientId } = result

    const body = (await req.json()) as Partial<Alert>
    const region = await resolveRegion(req, clientId)
    const updated: Alert = {
      ...alert,
      name: body.name !== undefined ? String(body.name).trim().slice(0, 80) || alert.name : alert.name,
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : alert.enabled,
      filters: body.filters ? normaliseFilters({ ...alert.filters, ...body.filters }, region) : alert.filters,
    }
    return json({ alert: await getStore().saveAlert(updated) })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const clientId = requireClientId(req)
    const ok = await getStore().deleteAlert((await params).id, clientId)
    return json({ deleted: ok }, { status: ok ? 200 : 404 })
  } catch (err) {
    return errorResponse(err)
  }
}
