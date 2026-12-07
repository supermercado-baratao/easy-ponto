import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { synchronizationModel } from '@/models/synchronization/model'

export const POST = async (
  request: Request,
  { params }: RouteContext<'/api/synchronizations/[id]/finish'>
): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId }) => {
    const { id } = await params
    await synchronizationModel.finish({ id, companyId })
  })
