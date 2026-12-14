import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandResult } from '@/models/device-command/types'

export const POST = async (
  request: Request,
  { params }: RouteContext<'/api/device-commands/[id]/result'>
): Promise<Response> =>
  await handleSynchronizationRequest(request, async ({ companyId, body }) => {
    const { id } = await params
    const { result } = body as { result: TDeviceCommandResult }
    await deviceCommandModel.finish({ id, companyId, result })
  })
