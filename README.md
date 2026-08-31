# PhoneScout

A phone-deal scanner you install to your home screen. It watches marketplaces for
phones listed below what that exact model actually sells for, and pushes you a
notification when one appears.

It is a **PWA**, not a native app: one codebase, installs to the home screen on
Android and iOS, and sends real push notifications on both. No app store, no
review process, nothing to sign up for.

## What it does

- **Saved searches ("alerts")** with filters for search words, price range,
  condition, brand, exact model, minimum storage, country, postal code + radius,
  which marketplaces to use, and required/banned keywords.
- **Deal scoring.** Every listing is matched to a phone model from its title
  (`iPhone 14 Pro Max 256GB` → `apple:iphone-14-pro-max:256`) and priced against
  the median that model has actually been listed at over the last 90 days, in
  USD, across every marketplace. "36% below the $704 median for this exact model"
  is the kind of thing it tells you — not just "cheap".
- **Notifications** when new matches appear, filtered by how far under market you
  want them to be (anything / 10% / 20% / 35%).
- **Worldwide, region-aware.** Your country is detected from the request's edge
  geo headers and can be overridden in Settings. It sets your currency, distance
  units, and which marketplaces are searched.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

It runs with zero configuration. Out of the box it uses an in-process store and a
built-in **demo marketplace** that generates plausible listings (including some
genuine bargains) so you can create an alert, scan, and see deal scoring work
before wiring up anything real.

To make it real, set up three things: a database, push keys, and at least one
marketplace. Copy `.env.example` to `.env.local` and work through it.

### 1. Database

Without `DATABASE_URL` the app keeps everything in memory. That is wiped on every
deploy and is **not shared between serverless instances**, so on Vercel your cron
job and your browser would be talking to different copies of the data. Any
Postgres works — Neon and Supabase both have a free tier:

```bash
DATABASE_URL=postgres://user:pass@host/db?sslmode=require
npm run db:init      # optional; the app also creates its tables on first use
```

### 2. Push notifications

```bash
npm run vapid        # prints the three env vars to set
```

Then in the app: Settings → Push notifications → Turn on → Send a test
notification.

**On iPhone this only works if the site is installed**: Share → Add to Home
Screen, then open it from the home screen icon and turn notifications on from
there. iOS 16.4+ required. Android and desktop Chrome/Edge/Firefox work from a
normal tab.

### 3. Marketplaces

| Source | Coverage | Setup |
| --- | --- | --- |
| **Demo** | everywhere | on by default; `DISABLE_DEMO_SOURCE=1` to hide |
| **eBay** | 19 country sites | free developer keys — **start here** |
| **Craigslist** | ~15 countries | `ENABLE_CRAIGSLIST=1`, no key |
| **HTML scrapers** | Marktplaats, Kleinanzeigen, Gumtree, OLX, Wallapop | `ENABLE_HTML_SOURCES=...`, opt-in |

**eBay** is the one worth setting up first: one set of free keys from
[developer.ebay.com](https://developer.ebay.com) covers the US, UK, Germany,
Netherlands, Australia, Canada and 13 more country sites through the official
Browse API, with proper price/condition filters. Set `EBAY_CLIENT_ID` and
`EBAY_CLIENT_SECRET`.

**Craigslist** needs no key — it reads the public RSS search feeds. It refuses
requests from many datacenter IP ranges, so expect it to work when you run
locally and to fail from a serverless host.

**HTML scrapers** are off by default and deliberately so. They fetch a search
page and read listings out of the markup using the selectors in
[`lib/sources/profiles.json`](lib/sources/profiles.json). Two honest caveats:
scraping is against several of these sites' terms of service and it is on you to
check what is permitted in your situation before enabling one; and the selectors
break whenever a site changes its markup, so treat the shipped profiles as
starting points you will need to maintain. When a profile stops matching, the
source reports "no results parsed" rather than silently returning nothing.

**Facebook Marketplace is not supported.** There is no public API, and scraping it
requires an authenticated session, which puts your account at risk of being
banned. That is a deliberate omission, not an oversight.

## Deploying to Vercel

```bash
vercel deploy
```

Set `DATABASE_URL`, the three `VAPID_*` vars, `CRON_SECRET`, and your marketplace
keys in the project's environment variables.

`vercel.json` registers an hourly cron on `/api/cron/scan`. **On the Hobby plan
Vercel only runs crons once a day**, which is far too slow for deal hunting — the
good listings are gone in an hour. Two ways around it:

- Upgrade to Pro, where the hourly schedule in `vercel.json` runs as written.
- Or point a free external scheduler ([cron-job.org](https://cron-job.org), a
  GitHub Action, a cron entry on any machine you own) at the endpoint every few
  minutes:

  ```
  POST https://your-app.vercel.app/api/cron/scan
  Authorization: Bearer $CRON_SECRET
  ```

  There is a helper for this: `CRON_SECRET=... npm run scan -- https://your-app.vercel.app`

`CRON_SECRET` is what stops anyone else from triggering your scans. Vercel Cron
sends it automatically; an external scheduler can pass `?secret=...` instead of
the header.

## How it works

```
cron ──▶ /api/cron/scan ──▶ runScan()
                              │
                              ├─ for each enabled alert, for each country:
                              │     query every configured source in parallel
                              │
                              ├─ normalise  → parse the model from the title,
                              │                convert the price to USD
                              ├─ score      → compare against the 90-day median
                              │                for that model + condition
                              ├─ store      → new listings inserted, existing
                              │                ones refreshed (prices drop)
                              ├─ match      → apply the alert's filters
                              └─ notify     → one web push per alert per run
```

| Path | What's there |
| --- | --- |
| `lib/sources/` | one file per marketplace, all behind a small `MarketplaceSource` interface |
| `lib/devices.ts` | the phone catalogue and the title parser |
| `lib/deals.ts` | median lookup and deal scoring |
| `lib/filters.ts` | filter normalisation and listing matching |
| `lib/scan.ts` | the scan pipeline above |
| `lib/db/` | store interface, Postgres implementation, in-memory fallback |
| `app/` | the PWA — Deals, Alerts, Settings — and the API routes |
| `public/sw.js` | service worker: offline shell, push, notification clicks |

### Adding a marketplace

Implement `MarketplaceSource` in `lib/sources/`, return `RawListing[]`, and add it
to the array in `lib/sources/index.ts`. Everything downstream — model parsing,
currency conversion, deal scoring, filtering, notifications — is shared, so an
adapter only has to know how to search one site.

For a site whose search page is plain HTML, you may not need code at all: add a
profile to `lib/sources/profiles.json` (or the `HTML_SOURCES` env var) and enable
it by id.

## Accounts and privacy

There are none. Each browser generates a random id on first load, keeps it in
`localStorage`, and sends it as an `x-client-id` header; alerts and push
subscriptions are scoped to it. Clearing site data loses your alerts, and opening
the app on a second device gives you a separate set.

This also means the API is only as private as that id is unguessable. It is a
v4 UUID, which is fine for personal use, but if you deploy this somewhere public
and care about the data, put real authentication in front of it.

## Known limits

- A listing's deal score needs at least 4 prior sightings of the same model
  before it can be computed. Early on, expect "not enough price history yet" —
  scores fill in on later scans as the corpus grows, and the score of a listing
  already stored is refreshed each time it is seen again.
- Notifications fire for newly *matched* listings. A price drop on a listing you
  have already been shown updates the feed but does not re-notify.
- Titles are matched against a fixed catalogue of models in `lib/devices.ts`.
  A phone that isn't in it still shows up in the feed, it just can't be
  price-checked. New models need adding there.
