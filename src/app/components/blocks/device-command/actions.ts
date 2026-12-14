'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { deviceCommandModel } from '@/models/device-command/model'
import { isOpenCommand } from '@/models/device-command/utils'

import type { TDeviceCommandState } from './types'

// A read, but the client follows the command the agent runs at the store, so it calls it until the command
// ends (#231)
export const checkDeviceCommand = async (
  id: string
): Promise<TDeviceCommandState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    const command = await deviceCommandModel.findCommand({ companyId, id })
    if (!isOpenCommand(command)) refresh()
    return command
  })
}
