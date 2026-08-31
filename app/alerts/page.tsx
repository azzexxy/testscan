'use client'

import { useCallback, useEffect, useState } from 'react'
import AlertEditor, { type AlertDraft } from '@/components/AlertEditor'
import { createAlert, deleteAlert, getAlerts, getRegion, scanNow, updateAlert } from '@/lib/client'
import { defaultFilters } from '@/lib/filters'
import type { Alert, Region } from '@/lib/types'

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [region, setRegion] = useState<Region | null>(null)
  const [draft, setDraft] = useState<AlertDraft | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [alertsRes, regionRes] = await Promise.all([getAlerts(), getRegion()])
      setAlerts(alertsRes.alerts)
      setRegion(regionRes.region)
    } catch (err) {
      setMessage((err as Error).message)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  function startNew() {
    if (!region) return
    setEditingId(null)
    setDraft({ name: '', filters: defaultFilters(region) })
  }

  function startEdit(alert: Alert) {
    setEditingId(alert.id)
    setDraft({ name: alert.name, filters: alert.filters })
  }

  async function save() {
    if (!draft) return
    setSaving(true)
    setMessage(null)
    try {
      if (editingId) {
        await updateAlert(editingId, { name: draft.name, filters: draft.filters })
      } else {
        await createAlert(draft.name || draft.filters.query, draft.filters)
      }
      setDraft(null)
      setEditingId(null)
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleEnabled(alert: Alert) {
    setBusyId(alert.id)
    try {
      await updateAlert(alert.id, { enabled: !alert.enabled })
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function remove(alert: Alert) {
    if (!confirm(`Delete "${alert.name}"?`)) return
    setBusyId(alert.id)
    try {
      await deleteAlert(alert.id)
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function testRun(alert: Alert) {
    setBusyId(alert.id)
    setMessage(null)
    try {
      const { stats } = await scanNow(alert.id)
      const errors = stats.errors.length
        ? ` · errors: ${stats.errors.map((e) => `${e.source} (${e.error})`).join('; ')}`
        : ''
      setMessage(`${alert.name}: ${stats.listingsFetched} listings checked, ${stats.matches} new match(es)${errors}`)
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <header className="top">
        <h1>Alerts</h1>
        {!draft && (
          <button className="primary sm" onClick={startNew} disabled={!region}>
            New alert
          </button>
        )}
      </header>

      {message && <div className="banner">{message}</div>}

      {draft && region && (
        <AlertEditor
          draft={draft}
          region={region}
          saving={saving}
          onChange={setDraft}
          onSave={save}
          onCancel={() => {
            setDraft(null)
            setEditingId(null)
          }}
        />
      )}

      {!draft && !alerts.length && (
        <div className="empty">
          <div className="big">🔔</div>
          <p>No alerts yet.</p>
          <p className="sub">An alert is a saved search. Every scan runs it and notifies you about new matches.</p>
        </div>
      )}

      {!draft &&
        alerts.map((alert) => (
          <div className="card" key={alert.id}>
            <div className="row between">
              <div className="grow">
                <div className="title">{alert.name}</div>
                <div className="meta">
                  &ldquo;{alert.filters.query}&rdquo; · {alert.filters.countries.join(', ') || 'any country'}
                  {alert.filters.maxPrice ? ` · under ${alert.filters.maxPrice} ${alert.filters.currency}` : ''}
                  {alert.filters.minDealScore
                    ? ` · ${Math.round(alert.filters.minDealScore * 100)}%+ under market`
                    : ''}
                </div>
                <div className="meta">
                  {alert.matchCount} match{alert.matchCount === 1 ? '' : 'es'}
                  {alert.lastScanAt
                    ? ` · last scanned ${new Date(alert.lastScanAt).toLocaleString()}`
                    : ' · never scanned'}
                </div>
              </div>
              <button
                className={`chip ${alert.enabled ? 'on' : ''}`}
                onClick={() => toggleEnabled(alert)}
                disabled={busyId === alert.id}
              >
                {alert.enabled ? 'On' : 'Off'}
              </button>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="sm" onClick={() => startEdit(alert)}>
                Edit
              </button>
              <button className="sm" onClick={() => testRun(alert)} disabled={busyId === alert.id}>
                {busyId === alert.id ? <span className="spin">⟳</span> : 'Run now'}
              </button>
              <button className="sm ghost danger" onClick={() => remove(alert)} disabled={busyId === alert.id}>
                Delete
              </button>
            </div>
          </div>
        ))}
    </>
  )
}
