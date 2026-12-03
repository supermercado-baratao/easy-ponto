'use server'

import { refresh } from 'next/cache'

import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { standbyPeriodModel } from '@/models/standby-period/model'

import type { TStandbyFormState, TStandbyFormValues } from './types'

export const save = async (
  state: TStandbyFormState,
  formData: FormData
): Promise<TStandbyFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TStandbyFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(standbyPeriodModel.update, state, formData)
    : await handleFormAction(standbyPeriodModel.create, state, formData)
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
