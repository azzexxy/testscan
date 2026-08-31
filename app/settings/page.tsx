'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  disablePush,
  enablePush,
  getRegion,
  getSources,
  getStatus,
  isIos,
  isStandalone,
  pushState,
  resetRegion,
  sendTestPush,
  setRegion,
  type PushState,
} from '@/lib/client'
import { COUNTRY_CURRENCY } from '@/lib/currency'
import type { Region } from '@/lib/types'

type Status = Awaited<ReturnType<typeof getStatus>>
type Sources = Awaited<ReturnType<typeof getSources>>['sources']

const COUNTRIES = Object.keys(COUNTRY_CURRENCY).sort()

export default function SettingsPage() {
  const [region, setRegionState] = useState<Region | null>(null)
  const [detected, setDetected] = useState<Region | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [sources, setSources] = useState<Sources>([])
  const [push, setPush] = useState<PushState>('unsupported')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [installed, setInstalled] = useState(true)

  const load = useCallback(async () => {
    try {
      const [geo, st, src] = await Promise.all([getRegion(), getStatus(), getSources()])
      setRegionState(geo.region)
      setDetected(geo.detected)
      setStatus(st)
      setSources(src.sources)
      setPush(await pushState())
      setInstalled(isStandalone())
    } catch (err) {
      setMessage((err as Error).message)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function changeCountry(country: string) {
    setBusy(true)
    try {
      const { region } = await setRegion(country)
      setRegionState(region)
      setMessage(`Region set to ${region.countryName}. New alerts will default to it.`)
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function useDetected() {
    setBusy(true)
    try {
      const { region } = await resetRegion()
      setRegionState(region)
      setMessage(`Back to auto-detect: ${region.countryName}.`)
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function togglePush() {
    setBusy(true)
    setMessage(null)
    try {
      setPush(push === 'on' ? await disablePush() : await enablePush())
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setBusy(true)
    try {
      const result = await sendTestPush()
      setMessage(
        result.sent
          ? `Sent to ${result.sent} device(s).`
          : `Nothing sent${result.skippedReason ? ` — ${result.skippedReason}` : ''}.`,
      )
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const pushLabel: Record<PushState, string> = {
    unsupported: 'This browser cannot receive web push',
    'not-configured': 'Server has no VAPID keys — see the README',
    denied: 'Blocked in browser settings',
    off: 'Off',
    on: 'On',
  }

  return (
    <>
      <header className="top">
        <h1>Settings</h1>
      </header>

      {message && <div className="banner">{message}</div>}

      {isIos() && !installed && (
        <div className="banner warn">
          On iPhone, notifications only work once this site is installed: tap <strong>Share</strong> →{' '}
          <strong>Add to Home Screen</strong>, then open it from the home screen icon.
        </div>
      )}

      <h2>Region</h2>
      <div className="card">
        <div className="field">
          <label>Country</label>
          <select value={region?.country ?? ''} disabled={busy} onChange={(e) => changeCountry(e.target.value)}>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c} — {COUNTRY_CURRENCY[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="sub">
          {region?.source === 'manual' ? 'Set by you.' : 'Detected from your connection.'}
          {detected && ` Detected: ${detected.countryName}${detected.city ? `, ${detected.city}` : ''}.`}
          {' '}Currency {region?.currency}, distances in {region?.distanceUnit}.
        </div>
        {region?.source === 'manual' && (
          <button className="sm ghost" style={{ marginTop: 10 }} onClick={useDetected} disabled={busy}>
            Use detected region
          </button>
        )}
      </div>

      <h2>Notifications</h2>
      <div className="card">
        <div className="row between">
          <div className="grow">
            <div className="title">Push notifications</div>
            <div className="meta">{pushLabel[push]}</div>
          </div>
          <button
            className={push === 'on' ? '' : 'primary'}
            onClick={togglePush}
            disabled={busy || push === 'unsupported' || push === 'not-configured' || push === 'denied'}
          >
            {push === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        </div>
        {push === 'on' && (
          <button className="sm ghost" style={{ marginTop: 10 }} onClick={test} disabled={busy}>
            Send a test notification
          </button>
        )}
      </div>

      <h2>Marketplaces</h2>
      <div className="card stack">
        {sources.map((s) => (
          <div key={s.id}>
            <div className="row between">
              <span className="title">{s.name}</span>
              <span className={`chip static ${s.configured && s.coversCountry ? 'on' : ''}`}>
                {!s.configured ? 'off' : s.coversCountry ? 'active' : 'other region'}
              </span>
            </div>
            {s.note && <div className="meta">{s.note}</div>}
          </div>
        ))}
      </div>

      <h2>Setup</h2>
      <div className="card stack">
        <Check ok={status?.persistent ?? false} label={`Storage: ${status?.storage ?? '…'}`} hint="Set DATABASE_URL for a Postgres database that survives restarts." />
        <Check ok={status?.push ?? false} label="Push keys configured" hint="Run `npm run vapid` and set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY." />
        <Check ok={status?.cronSecret ?? false} label="Cron secret set" hint="Set CRON_SECRET so only your scheduler can trigger scans." />
        <Check
          ok={(status?.sourcesReady.length ?? 0) > 0}
          label={`Active marketplaces: ${status?.sourcesReady.join(', ') || 'none'}`}
          hint="Add eBay API keys, or enable another source, to scan real listings."
        />
        {status?.lastScan && (
          <div className="meta">
            Last scan {new Date(status.lastScan.finishedAt).toLocaleString()} — {status.lastScan.stats.listingsFetched}{' '}
            listings, {status.lastScan.stats.matches} matches.
          </div>
        )}
      </div>
    </>
  )
}

function Check({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div>
      <div className="row" style={{ gap: 8 }}>
        <span>{ok ? '✅' : '⚠️'}</span>
        <span className="title grow">{label}</span>
      </div>
      {!ok && <div className="meta" style={{ paddingLeft: 26 }}>{hint}</div>}
    </div>
  )
}
