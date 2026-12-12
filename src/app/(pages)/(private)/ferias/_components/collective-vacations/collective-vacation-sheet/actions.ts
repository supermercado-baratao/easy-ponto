'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { collectiveVacationModel } from '@/models/collective-vacation/model'

import type {
  TCollectiveVacationFormValues,
  TPreviewState,
  TSaveState
} from './types'

export const previewCollectiveVacation = async (
  _state: TPreviewState,
  formData: FormData
): Promise<TPreviewState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TCollectiveVacationFormValues
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    collectiveVacationModel.preview,
    {},
    formData
  )
  return { ...result, values }
}

export const saveCollectiveVacation = async (
  _state: TSaveState,
  formData: FormData
): Promise<TSaveState> => {
  const { company, actor } = await requireEditor()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.has('id')
    ? await handleFormAction(
        withActor(collectiveVacationModel.update, actor),
        {},
        formData
      )
    : await handleFormAction(
        withActor(collectiveVacationModel.create, actor),
        {},
        formData
      )
  if (success) refresh()
  return { success, errors, fatalError, message, action }
}
