'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { userModel } from '@/models/user/model'

import type {
  TEmploymentFormState,
  TEmploymentFormValues,
  TUndoState
} from './types'

export const save = async (
  state: TEmploymentFormState,
  formData: FormData
): Promise<TEmploymentFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TEmploymentFormValues
  formData.set('companyId', company.id)
  // The previous contracts are edited by their id, and the readmission takes the employee's
  const { success, errors, fatalError, message, action } = formData.get(
    'userId'
  )
    ? await handleFormAction(userModel.updateEmployment, state, formData)
    : await handleFormAction(userModel.readmit, state, formData)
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

export const undoReadmission = async (
  _state: TUndoState,
  formData: FormData
): Promise<TUndoState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await userModel.undoReadmission({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}
