'use client'

import { formatMoney } from '@/lib/currency'
import type { Listing } from '@/lib/types'

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (!isFinite(mins)) return ''
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

export default function ListingCard({ listing }: { listing: Listing }) {
  const score = listing.dealScore
  const dealClass = score === null ? 'deal neutral' : score >= 0.02 ? 'deal' : score <= -0.02 ? 'deal over' : 'deal neutral'
  const dealLabel =
    score === null
      ? 'No price history yet'
      : score >= 0.02
        ? `${Math.round(score * 100)}% under market`
        : score <= -0.02
          ? `${Math.round(-score * 100)}% over market`
          : 'At market price'

  const place = [listing.city, listing.country].filter(Boolean).join(', ')

  return (
    <a className="card listing" href={listing.url} target="_blank" rel="noreferrer noopener">
      {listing.imageUrl ? (
        // Remote marketplace images vary wildly in size; a plain img keeps it simple.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="thumb" src={listing.imageUrl} alt="" loading="lazy" />
      ) : (
        <div className="thumb">📱</div>
      )}
      <div className="grow stack" style={{ gap: 6 }}>
        <div className="title">{listing.title}</div>
        <div className="row between">
          <span className="price">{formatMoney(listing.price, listing.currency)}</span>
          <span className={dealClass}>{dealLabel}</span>
        </div>
        <div className="meta">
          {listing.source}
          {place ? ` · ${place}` : ''}
          {listing.device?.storageGb ? ` · ${listing.device.storageGb}GB` : ''}
          {listing.condition !== 'unknown' ? ` · ${listing.condition}` : ''}
          {listing.postedAt ? ` · ${timeAgo(listing.postedAt)}` : ''}
        </div>
        {score !== null && listing.dealReason && <div className="meta">{listing.dealReason}</div>}
      </div>
    </a>
  )
}
