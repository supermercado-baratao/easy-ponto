'use server'

import { refresh } from 'next/cache'

import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { punchReasonModel } from '@/models/punch-reason/model'

import type { TPunchReasonFormState, TPunchReasonFormValues } from './types'

export const save = async (
  state: TPunchReasonFormState,
  formData: FormData
): Promise<TPunchReasonFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TPunchReasonFormValues
  formData.set('companyId', company.id)
  const { data, success, errors, fatalError, message, action } = formData.get(
    'id'
  )
    ? await handleFormAction(punchReasonModel.update, state, formData)
    : await handleFormAction(punchReasonModel.create, state, formData)
  if (success) refresh()
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    reason: data
      ? {
          id: data.id,
          name: data.name,
          inclusion: data.inclusion,
          disregard: data.disregard
        }
      : undefined,
    values: success ? undefined : values
  }
}
