'use client'

import { useEffect, useState } from 'react'
import { getModels, getSources } from '@/lib/client'
import type { AlertFilters, Condition, Region } from '@/lib/types'

const CONDITIONS: Condition[] = ['new', 'refurbished', 'used', 'for-parts']

const DEAL_LEVELS = [
  { label: 'Anything', value: 0 },
  { label: '10% under', value: 0.1 },
  { label: '20% under', value: 0.2 },
  { label: '35% under', value: 0.35 },
]

export interface AlertDraft {
  name: string
  filters: AlertFilters
}

export default function AlertEditor({
  draft,
  region,
  onChange,
  onSave,
  onCancel,
  saving,
}: {
  draft: AlertDraft
  region: Region
  onChange: (draft: AlertDraft) => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
}) {
  const [models, setModels] = useState<{ key: string; brand: string; model: string }[]>([])
  const [brands, setBrands] = useState<string[]>([])
  const [sources, setSources] = useState<{ id: string; name: string; configured: boolean; coversCountry: boolean; note: string | null }[]>([])

  useEffect(() => {
    void getModels().then((d) => {
      setModels(d.models)
      setBrands(d.brands)
    })
    void getSources().then((d) => setSources(d.sources))
  }, [])

  const f = draft.filters
  const set = (patch: Partial<AlertFilters>) => onChange({ ...draft, filters: { ...f, ...patch } })
  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const unit = region.distanceUnit
  const radiusDisplay = f.radiusKm === null ? '' : unit === 'mi' ? Math.round(f.radiusKm * 0.621371) : Math.round(f.radiusKm)

  return (
    <div className="card">
      <div className="field">
        <label>Alert name</label>
        <input
          value={draft.name}
          placeholder="Cheap iPhone 14"
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
      </div>

      <div className="field">
        <label>Search words</label>
        <input value={f.query} placeholder="iphone 14 pro" onChange={(e) => set({ query: e.target.value })} />
        <div className="sub" style={{ marginTop: 4 }}>Sent to each marketplace as the search query.</div>
      </div>

      <div className="fields-2">
        <div className="field">
          <label>Min price ({f.currency})</label>
          <input
            type="number"
            inputMode="numeric"
            value={f.minPrice ?? ''}
            onChange={(e) => set({ minPrice: e.target.value === '' ? null : Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Max price ({f.currency})</label>
          <input
            type="number"
            inputMode="numeric"
            value={f.maxPrice ?? ''}
            onChange={(e) => set({ maxPrice: e.target.value === '' ? null : Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="field">
        <label>Only notify me when it is at least this far under market</label>
        <div className="row wrap">
          {DEAL_LEVELS.map((level) => (
            <button
              key={level.value}
              className={`chip ${f.minDealScore === level.value ? 'on' : ''}`}
              onClick={() => set({ minDealScore: level.value })}
            >
              {level.label}
            </button>
          ))}
        </div>
        <div className="sub" style={{ marginTop: 6 }}>
          Compared against the median price the same model has been listed at in the last 90 days.
        </div>
      </div>

      <div className="field">
        <label>Condition</label>
        <div className="row wrap">
          {CONDITIONS.map((c) => (
            <button
              key={c}
              className={`chip ${f.conditions.includes(c) ? 'on' : ''}`}
              onClick={() => set({ conditions: toggle(f.conditions, c) })}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="fields-2">
        <div className="field">
          <label>Postal code</label>
          <input
            value={f.postalCode ?? ''}
            placeholder={region.country === 'US' ? '94103' : '1011'}
            onChange={(e) => set({ postalCode: e.target.value || null })}
          />
        </div>
        <div className="field">
          <label>Within ({unit})</label>
          <input
            type="number"
            inputMode="numeric"
            value={radiusDisplay}
            placeholder="50"
            onChange={(e) => {
              const v = e.target.value
              if (v === '') return set({ radiusKm: null })
              const n = Number(v)
              set({ radiusKm: unit === 'mi' ? Math.round(n / 0.621371) : n })
            }}
          />
        </div>
      </div>

      <details>
        <summary>More filters</summary>
        <div style={{ paddingTop: 10 }}>
          <div className="field">
            <label>Countries to search</label>
            <input
              value={f.countries.join(', ')}
              placeholder="US, CA"
              onChange={(e) =>
                set({ countries: e.target.value.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean) })
              }
            />
          </div>

          <div className="field">
            <label>Brands</label>
            <div className="row wrap">
              {brands.map((b) => (
                <button
                  key={b}
                  className={`chip ${f.brands.includes(b) ? 'on' : ''}`}
                  onClick={() => set({ brands: toggle(f.brands, b) })}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Exact models (optional)</label>
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) set({ models: toggle(f.models, e.target.value) })
              }}
            >
              <option value="">Add a model…</option>
              {models.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.brand} {m.model}
                </option>
              ))}
            </select>
            {f.models.length > 0 && (
              <div className="row wrap" style={{ marginTop: 8 }}>
                {f.models.map((key) => (
                  <button key={key} className="chip on" onClick={() => set({ models: toggle(f.models, key) })}>
                    {models.find((m) => m.key === key)?.model ?? key} ✕
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label>Minimum storage (GB)</label>
            <input
              type="number"
              inputMode="numeric"
              value={f.minStorageGb ?? ''}
              placeholder="128"
              onChange={(e) => set({ minStorageGb: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </div>

          <div className="field">
            <label>Marketplaces (none selected = all available here)</label>
            <div className="row wrap">
              {sources.map((s) => (
                <button
                  key={s.id}
                  className={`chip ${f.sources.includes(s.id) ? 'on' : ''}`}
                  title={s.note ?? undefined}
                  onClick={() => set({ sources: toggle(f.sources, s.id) })}
                >
                  {s.name}
                  {!s.configured ? ' (off)' : !s.coversCountry ? ' (other region)' : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Skip listings containing</label>
            <textarea
              rows={3}
              value={f.excludeKeywords.join(', ')}
              onChange={(e) =>
                set({ excludeKeywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })
              }
            />
          </div>

          <div className="field">
            <label>Must contain</label>
            <input
              value={f.includeKeywords.join(', ')}
              placeholder="unlocked"
              onChange={(e) =>
                set({ includeKeywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })
              }
            />
          </div>
        </div>
      </details>

      <div className="row" style={{ marginTop: 14 }}>
        <button className="primary grow" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save alert'}
        </button>
        <button className="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  )
}
