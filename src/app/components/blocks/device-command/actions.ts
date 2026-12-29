'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { deviceCommandModel } from '@/models/device-command/model'
import { isOpenCommand } from '@/models/device-command/utils'

import type { TDeviceCommandState } from './types'

// A read, but the client follows the commands the agent runs at the store, so it calls it until they
// end (#231)
export const checkDeviceCommands = async (
  ids: string[]
): Promise<TDeviceCommandState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    const commands = await deviceCommandModel.findCommands({ companyId, ids })
    if (commands.some((command) => !isOpenCommand(command))) refresh()
    return commands
  })
}
