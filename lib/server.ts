import { getStore } from './db'
import { detectRegion, regionForCountry } from './geo'
import type { Region } from './types'

export const CLIENT_HEADER = 'x-client-id'

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/**
 * Identifies the browser. There are no accounts: each install generates an id
 * and keeps it in localStorage, which scopes alerts and push subscriptions
 * without asking anyone to sign up.
 */
export function requireClientId(req: Request): string {
  const id = req.headers.get(CLIENT_HEADER)?.trim()
  if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    throw new HttpError(400, `Missing or malformed ${CLIENT_HEADER} header`)
  }
  return id
}

/** A stored manual choice wins; otherwise fall back to edge geo headers. */
export async function resolveRegion(req: Request, clientId?: string): Promise<Region> {
  const store = getStore()
  if (clientId) {
    const saved = await store.getClientRegion(clientId)
    if (saved?.source === 'manual') return saved
  }
  return detectRegion(req.headers)
}

export function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, init)
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status })
  const message = err instanceof Error ? err.message : String(err)
  console.error('[api]', message)
  return Response.json({ error: message }, { status: 500 })
}

export function fallbackRegion(country = 'US'): Region {
  return regionForCountry(country)
}
