'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'

import type { TSwapStagesFormValues, TSwapStagesState } from './types'

export const swapStages = async (
  state: TSwapStagesState,
  formData: FormData
): Promise<TSwapStagesState> => {
  const { company, actor } = await requireEditor()
  const values = Object.fromEntries(formData) as TSwapStagesFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(shiftAssignmentModel.swapStages, actor),
      state,
      formData
    )
  if (success) refresh()
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : values
  }
}
