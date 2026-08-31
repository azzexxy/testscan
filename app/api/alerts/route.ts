import { randomUUID } from 'node:crypto'
import { getStore } from '@/lib/db'
import { normaliseFilters } from '@/lib/filters'
import { errorResponse, json, requireClientId, resolveRegion } from '@/lib/server'
import type { Alert } from '@/lib/types'

export const dynamic = 'force-dynamic'

const MAX_ALERTS_PER_CLIENT = Number(process.env.MAX_ALERTS_PER_CLIENT || 25)

export async function GET(req: Request) {
  try {
    const clientId = requireClientId(req)
    const store = getStore()
    await store.touchClient(clientId)
    return json({ alerts: await store.listAlerts(clientId) })
  } catch (err) {
    return errorResponse(err)
  }
}

export async function POST(req: Request) {
  try {
    const clientId = requireClientId(req)
    const store = getStore()
    await store.touchClient(clientId)

    const existing = await store.listAlerts(clientId)
    if (existing.length >= MAX_ALERTS_PER_CLIENT) {
      return json({ error: `Alert limit reached (${MAX_ALERTS_PER_CLIENT})` }, { status: 409 })
    }

    const body = (await req.json()) as Partial<Alert>
    const region = await resolveRegion(req, clientId)
    const filters = normaliseFilters(body.filters ?? {}, region)
    const alert: Alert = {
      id: randomUUID(),
      clientId,
      name: (body.name || filters.query || 'Untitled alert').toString().trim().slice(0, 80),
      enabled: body.enabled ?? true,
      filters,
      createdAt: new Date().toISOString(),
      lastScanAt: null,
      lastMatchAt: null,
      matchCount: 0,
    }
    return json({ alert: await store.saveAlert(alert) }, { status: 201 })
  } catch (err) {
    return errorResponse(err)
  }
}
