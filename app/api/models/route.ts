import { BRANDS, MODELS } from '@/lib/devices'
import { json } from '@/lib/server'

export const dynamic = 'force-static'

export async function GET() {
  const models = MODELS.map((m) => ({ key: m.key, brand: m.brand, model: m.model })).sort((a, b) =>
    a.brand === b.brand ? a.model.localeCompare(b.model) : a.brand.localeCompare(b.brand),
  )
  return json({ brands: BRANDS, models })
}
