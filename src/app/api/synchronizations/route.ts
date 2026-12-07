import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'

export const POST = async (request: Request): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId }) =>
    synchronizationModel.start({ companyId, origin: 'automatic' })
  )
