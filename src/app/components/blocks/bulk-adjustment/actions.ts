'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'

import type {
  TBulkAdjustmentFormValues,
  TPreviewState,
  TSaveState
} from './types'

export const previewBulkAdjustment = async (
  _state: TPreviewState,
  formData: FormData
): Promise<TPreviewState> => {
  const { company } = await requireEditor()
  // The employees marked stay in the state of the sheet
  const values = Object.fromEntries(
    [...formData].filter(([key]) => !key.endsWith('[]'))
  ) as TBulkAdjustmentFormValues
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    shiftAssignmentModel.previewAdjustments,
    {},
    formData
  )
  return { ...result, values }
}

export const saveBulkAdjustment = async (
  _state: TSaveState,
  formData: FormData
): Promise<TSaveState> => {
  const { company, actor } = await requireEditor()
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    withActor(shiftAssignmentModel.saveAdjustments, actor),
    {},
    formData
  )
  if (result.success) refresh()
  return result
}
