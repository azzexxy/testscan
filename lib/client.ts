'use client'

import type { Alert, AlertFilters, Listing, Region } from './types'

const CLIENT_KEY = 'phonescout:client-id'

/** One id per browser install; it is what scopes alerts and notifications. */
export function clientId(): string {
  if (typeof window === 'undefined') return ''
  let id = localStorage.getItem(CLIENT_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(CLIENT_KEY, id)
  }
  return id
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-client-id': clientId(),
      ...init.headers,
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`)
  return data as T
}

export const getRegion = () => api<{ region: Region; detected: Region }>('/api/geo')
export const setRegion = (country: string) =>
  api<{ region: Region }>('/api/geo', { method: 'POST', body: JSON.stringify({ country }) })
export const resetRegion = () =>
  api<{ region: Region }>('/api/geo', { method: 'POST', body: JSON.stringify({ reset: true }) })

export const getAlerts = () => api<{ alerts: Alert[] }>('/api/alerts')
export const createAlert = (name: string, filters: Partial<AlertFilters>) =>
  api<{ alert: Alert }>('/api/alerts', { method: 'POST', body: JSON.stringify({ name, filters }) })
export const updateAlert = (id: string, patch: Partial<Alert>) =>
  api<{ alert: Alert }>(`/api/alerts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
export const deleteAlert = (id: string) => api<{ deleted: boolean }>(`/api/alerts/${id}`, { method: 'DELETE' })

export const getListings = (params: { alertId?: string; minDealScore?: number; limit?: number } = {}) => {
  const q = new URLSearchParams()
  if (params.alertId) q.set('alertId', params.alertId)
  if (params.minDealScore != null) q.set('minDealScore', String(params.minDealScore))
  if (params.limit) q.set('limit', String(params.limit))
  return api<{ listings: Listing[] }>(`/api/listings?${q}`)
}

export const scanNow = (alertId?: string) =>
  api<{ stats: { listingsFetched: number; matches: number; errors: { source: string; error: string }[] } }>(
    '/api/scan',
    { method: 'POST', body: JSON.stringify({ alertId }) },
  )

export const getSources = () =>
  api<{ region: Region; sources: { id: string; name: string; countries: string[] | 'global'; configured: boolean; coversCountry: boolean; note: string | null }[] }>(
    '/api/sources',
  )

export const getStatus = () =>
  api<{
    storage: string
    persistent: boolean
    push: boolean
    cronSecret: boolean
    region: Region
    sourcesReady: string[]
    lastScan: { finishedAt: string; stats: { listingsFetched: number; matches: number } } | null
  }>('/api/status')

export const getModels = () => api<{ brands: string[]; models: { key: string; brand: string; model: string }[] }>('/api/models')

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export type PushState = 'unsupported' | 'not-configured' | 'denied' | 'off' | 'on'

export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return 'unsupported'
  }
  const { enabled } = await api<{ enabled: boolean }>('/api/push/subscribe')
  if (!enabled) return 'not-configured'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.ready
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off'
}

export async function enablePush(): Promise<PushState> {
  const { publicKey } = await api<{ publicKey: string | null }>('/api/push/subscribe')
  if (!publicKey) return 'not-configured'

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'

  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    }))

  await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) })
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) {
    await api('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) })
    await sub.unsubscribe()
  }
  return 'off'
}

export const sendTestPush = () =>
  api<{ sent: number; failed: number; skippedReason?: string }>('/api/push/test', { method: 'POST' })

/** iOS only allows web push once the site is installed to the home screen. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !('MSStream' in window)
}
