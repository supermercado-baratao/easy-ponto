'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { journeyRegimeModel } from '@/models/journey-regime/model'

import type {
  TRegimeVersionFormState,
  TRegimeVersionFormValues,
  TRemoveRegimeVersionState
} from './types'

export const save = async (
  state: TRegimeVersionFormState,
  formData: FormData
): Promise<TRegimeVersionFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TRegimeVersionFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(journeyRegimeModel.update, state, formData)
    : await handleFormAction(journeyRegimeModel.create, state, formData)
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

export const remove = async (
  _state: TRemoveRegimeVersionState,
  formData: FormData
): Promise<TRemoveRegimeVersionState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await journeyRegimeModel.remove({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}
