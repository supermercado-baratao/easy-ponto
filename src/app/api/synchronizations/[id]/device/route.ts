import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TSynchronizationDevice } from '@/models/synchronization/types'

export const POST = async (
  request: Request,
  { params }: RouteContext<'/api/synchronizations/[id]/device'>
): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId, body }) => {
    const { id } = await params
    return await synchronizationModel.receiveDevice({
      ...(body as { device: TSynchronizationDevice }),
      id,
      companyId
    })
  })
