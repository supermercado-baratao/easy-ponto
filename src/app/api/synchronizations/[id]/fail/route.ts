import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TSynchronizationFailure } from '@/models/synchronization/types'

export const POST = async (
  request: Request,
  { params }: RouteContext<'/api/synchronizations/[id]/fail'>
): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId, body }) => {
    const { id } = await params
    return await synchronizationModel.fail({
      ...(body as { failure: TSynchronizationFailure }),
      id,
      companyId
    })
  })
