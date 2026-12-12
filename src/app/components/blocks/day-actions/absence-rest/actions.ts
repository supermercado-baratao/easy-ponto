'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { absenceModel } from '@/models/absence/model'

import type { TApplyRestFormState } from './types'

export const applyRest = async (
  state: TApplyRestFormState,
  formData: FormData
): Promise<TApplyRestFormState> => {
  const { company, actor } = await requireEditor()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(absenceModel.applyRest, actor),
      state,
      formData
    )
  if (success) refresh()
  return { success, errors, fatalError, message, action }
}
