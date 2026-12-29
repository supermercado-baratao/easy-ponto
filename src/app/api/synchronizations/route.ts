import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TSynchronizationRequestMessage } from '@/models/synchronization/types'

// A run the editor asked for carries the id of the request, and the agent's own interval doesn't (#206)
export const POST = async (request: Request): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId, body }) => {
    const message = body as Partial<TSynchronizationRequestMessage> & {
      deviceId?: string
    }
    return await synchronizationModel.start({
      ...message,
      companyId,
      origin: message.requestId ? 'manual' : 'automatic'
    })
  })
