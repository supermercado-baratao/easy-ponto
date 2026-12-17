'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { hoursBankModel } from '@/models/hours-bank/model'

import type {
  TPaymentFormState,
  TPaymentFormValues,
  TRemovePaymentState
} from './types'

export const save = async (
  state: TPaymentFormState,
  formData: FormData
): Promise<TPaymentFormState> => {
  const { company, actor } = await requireEditor()
  const values = Object.fromEntries(formData) as TPaymentFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(
        withActor(hoursBankModel.updatePayment, actor),
        state,
        formData
      )
    : await handleFormAction(
        withActor(hoursBankModel.createPayment, actor),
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

export const removePayment = async (
  _state: TRemovePaymentState,
  formData: FormData
): Promise<TRemovePaymentState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await hoursBankModel.removePayment(
      {
        id: formData.get('id') as string,
        companyId
      },
      actor
    )
    refresh()
    return null
  })
}
