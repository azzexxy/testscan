import { pushToClient } from '@/lib/push'
import { errorResponse, json, requireClientId } from '@/lib/server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const clientId = requireClientId(req)
    const result = await pushToClient(clientId, {
      title: 'PhoneScout is watching',
      body: 'Notifications are working. You will get one like this when a cheap phone shows up.',
      url: '/',
      tag: 'test',
    })
    return json(result)
  } catch (err) {
    return errorResponse(err)
  }
}
