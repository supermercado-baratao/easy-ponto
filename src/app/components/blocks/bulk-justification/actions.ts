'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { justificationModel } from '@/models/justification/model'

import type {
  TBulkJustificationFormValues,
  TPreviewState,
  TSaveState
} from './types'

export const previewBulkJustification = async (
  _state: TPreviewState,
  formData: FormData
): Promise<TPreviewState> => {
  const { company } = await requireEditor()
  // The employees marked stay in the state of the sheet
  const values = Object.fromEntries(
    [...formData].filter(([key]) => !key.endsWith('[]'))
  ) as TBulkJustificationFormValues
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    justificationModel.previewMany,
    {},
    formData
  )
  return { ...result, values }
}

export const saveBulkJustification = async (
  _state: TSaveState,
  formData: FormData
): Promise<TSaveState> => {
  const { company, actor } = await requireEditor()
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    withActor(justificationModel.createMany, actor),
    {},
    formData
  )
  if (result.success) refresh()
  return result
}
