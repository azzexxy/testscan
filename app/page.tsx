'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import ListingCard from '@/components/ListingCard'
import { getAlerts, getListings, scanNow } from '@/lib/client'
import type { Alert, Listing } from '@/lib/types'

const DEAL_FILTERS = [
  { label: 'All', value: undefined },
  { label: 'Under market', value: 0.05 },
  { label: 'Bargains', value: 0.2 },
  { label: 'Steals', value: 0.35 },
]

export default function FeedPage() {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [alertId, setAlertId] = useState<string | undefined>()
  const [minDealScore, setMinDealScore] = useState<number | undefined>()
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [a, l] = await Promise.all([getAlerts(), getListings({ alertId, minDealScore, limit: 120 })])
      setAlerts(a.alerts)
      setListings(l.listings)
      setMessage(null)
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [alertId, minDealScore])

  useEffect(() => {
    // The alert deep-linked from a notification opens pre-filtered.
    const fromNotification = new URLSearchParams(window.location.search).get('alert')
    if (fromNotification) setAlertId(fromNotification)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function handleScan() {
    setScanning(true)
    setMessage(null)
    try {
      const { stats } = await scanNow(alertId)
      const errors = stats.errors.length ? ` · ${stats.errors.length} source error(s)` : ''
      setMessage(`Checked ${stats.listingsFetched} listings, ${stats.matches} new match(es)${errors}`)
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setScanning(false)
    }
  }

  return (
    <>
      <header className="top">
        <h1>Deals</h1>
        <button className="primary sm" onClick={handleScan} disabled={scanning || !alerts.length}>
          {scanning ? <span className="spin">⟳</span> : 'Scan now'}
        </button>
      </header>

      {message && <div className="banner">{message}</div>}

      <div className="row wrap" style={{ marginBottom: 12 }}>
        {DEAL_FILTERS.map((f) => (
          <button
            key={f.label}
            className={`chip ${minDealScore === f.value ? 'on' : ''}`}
            onClick={() => setMinDealScore(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {alerts.length > 1 && (
        <div className="field">
          <select value={alertId ?? ''} onChange={(e) => setAlertId(e.target.value || undefined)}>
            <option value="">All alerts</option>
            {alerts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <div className="empty">
          <div className="big spin">⟳</div>
          Loading
        </div>
      ) : !alerts.length ? (
        <div className="empty">
          <div className="big">🔔</div>
          <p>No alerts yet.</p>
          <p className="sub">Create one and PhoneScout will start watching marketplaces for you.</p>
          <Link className="btn" href="/alerts" style={{ display: 'inline-block', marginTop: 12 }}>
            Create an alert
          </Link>
        </div>
      ) : !listings.length ? (
        <div className="empty">
          <div className="big">🔍</div>
          <p>Nothing matched yet.</p>
          <p className="sub">Hit “Scan now”, or loosen the filters on your alert.</p>
        </div>
      ) : (
        listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)
      )}
    </>
  )
}
