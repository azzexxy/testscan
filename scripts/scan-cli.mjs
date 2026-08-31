#!/usr/bin/env node
/**
 * Triggers a scan over HTTP. Point an external scheduler (cron-job.org, a
 * GitHub Action, a cron entry on any machine) at this, or run it by hand:
 *
 *   npm run scan -- https://your-app.vercel.app
 */
const base = (process.argv[2] || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')
const secret = process.env.CRON_SECRET

const res = await fetch(`${base}/api/cron/scan`, {
  method: 'POST',
  headers: secret ? { authorization: `Bearer ${secret}` } : {},
})
const body = await res.json().catch(() => ({}))
console.log(res.status, JSON.stringify(body, null, 2))
process.exit(res.ok ? 0 : 1)
