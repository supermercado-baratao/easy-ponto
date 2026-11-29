'use server'

import { refresh } from 'next/cache'

import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { absenceModel } from '@/models/absence/model'

import type { TApplyRestFormState } from './types'

export const applyRest = async (
  state: TApplyRestFormState,
  formData: FormData
): Promise<TApplyRestFormState> => {
  const { company } = await requireEditor()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(absenceModel.applyRest, state, formData)
  if (success) refresh()
  return { success, errors, fatalError, message, action }
}
