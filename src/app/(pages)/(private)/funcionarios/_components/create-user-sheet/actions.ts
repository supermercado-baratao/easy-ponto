'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { userModel } from '@/models/user/model'

import type { TCreateUserFormState, TCreateUserFormValues } from './types'

export const create = async (
  state: TCreateUserFormState,
  formData: FormData
): Promise<TCreateUserFormState> => {
  const { company, actor } = await requireEditor()
  const values = Object.fromEntries(formData) as TCreateUserFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action, data } =
    await handleFormAction(withActor(userModel.create, actor), state, formData)
  if (success) refresh()
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    data: data ? { id: data.id } : null,
    values: success ? undefined : values
  }
}
