import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'

export const POST = async (
  request: Request,
  { params }: RouteContext<'/api/synchronizations/[id]/records'>
): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId, body }) => {
    const { id } = await params
    return await synchronizationModel.receiveRecords({
      ...(body as { afd: string }),
      id,
      companyId
    })
  })
