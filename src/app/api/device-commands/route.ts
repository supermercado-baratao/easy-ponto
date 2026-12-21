import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { deviceCommandModel } from '@/models/device-command/model'

// The agent takes the pending commands of its company, named only by the token (#231)
export const POST = async (request: Request): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId }) =>
    deviceCommandModel.claim({ companyId, executedBy: 'agent' })
  )
