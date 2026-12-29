'use server'

import { refresh } from 'next/cache'

import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { deviceCommandModel } from '@/models/device-command/model'

export const sendToDevice = async (
  _state: TDeviceCommandState,
  formData: FormData
): Promise<TDeviceCommandState> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceCommandModel.requestSaveUser(
        {
          companyId: company.id,
          userId: formData.get('id') as string,
          deviceId: formData.get('deviceId')?.toString()
        },
        actor
      )
  )
  if (result.success) refresh()
  return result
}

export const removeFromDevice = async (
  _state: TDeviceCommandState,
  formData: FormData
): Promise<TDeviceCommandState> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceCommandModel.requestRemoveUser(
        {
          companyId: company.id,
          userId: formData.get('id') as string,
          deviceId: formData.get('deviceId')?.toString()
        },
        actor
      )
  )
  if (result.success) refresh()
  return result
}
