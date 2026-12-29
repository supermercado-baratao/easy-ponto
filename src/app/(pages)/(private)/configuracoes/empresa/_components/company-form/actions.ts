'use server'

import { refresh } from 'next/cache'

import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { handleAction, type TActionState } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import type { Company } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import type {
  TCompanyChange,
  TDeviceCompanyField
} from '@/models/company/types'
import { deviceCommandModel } from '@/models/device-command/model'
import { synchronizationModel } from '@/models/synchronization/model'

import type { TCompanyFormValues, TCompanyState } from './types'

export const save = async (
  state: TCompanyState,
  formData: FormData
): Promise<TCompanyState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TCompanyFormValues
  formData.delete('updatedAt')
  formData.set('id', company.id)
  const result = await handleFormAction(companyModel.save, state, formData)
  if (result.success) {
    refresh()
    return { ...result, values: undefined }
  }
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return { ...result, values }
}

export const loadDeviceChanges = async (
  deviceId?: string
): Promise<TActionState<TCompanyChange[]>> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(() =>
    synchronizationModel.loadCompanyChanges({ companyId, deviceId })
  )
}

export const synchronizeFromDevice = async (
  fields: TDeviceCompanyField[],
  deviceId?: string
): Promise<TActionState<Company>> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    const data = await synchronizationModel.synchronizeCompany({
      companyId,
      deviceId,
      fields
    })
    refresh()
    return data
  })
}

export const sendToDevice = async (
  deviceId?: string
): Promise<TDeviceCommandState> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceCommandModel.requestSaveCompany(
        { companyId: company.id, deviceId },
        actor
      )
  )
  if (result.success) refresh()
  return result
}
