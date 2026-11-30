'use server'

import { refresh } from 'next/cache'

import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { vacationPlanModel } from '@/models/vacation-plan/model'

import type { TPeriodFormState, TPeriodFormValues } from './types'

export const save = async (
  _state: TPeriodFormState,
  formData: FormData
): Promise<TPeriodFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TPeriodFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = values.id
    ? await handleFormAction(vacationPlanModel.update, {}, formData)
    : await handleFormAction(vacationPlanModel.create, {}, formData)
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
