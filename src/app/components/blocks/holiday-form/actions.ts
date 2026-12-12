'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { holidayModel } from '@/models/holiday/model'

import type { THolidayFormState, THolidayFormValues } from './types'

export const save = async (
  state: THolidayFormState,
  formData: FormData
): Promise<THolidayFormState> => {
  const { company, actor } = await requireEditor()
  const values = Object.fromEntries(formData) as THolidayFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(
        withActor(holidayModel.update, actor),
        state,
        formData
      )
    : await handleFormAction(
        withActor(holidayModel.create, actor),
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
