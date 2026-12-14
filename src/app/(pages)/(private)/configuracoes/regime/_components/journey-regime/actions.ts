'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { journeyRegimeModel } from '@/models/journey-regime/model'

import type {
  TRegimeVersionFormState,
  TRegimeVersionFormValues,
  TRemoveRegimeVersionState
} from './types'

const getValues = (formData: FormData): TRegimeVersionFormValues => ({
  ...(Object.fromEntries(
    [...formData].filter(([key]) => !key.endsWith('[]'))
  ) as Omit<
    TRegimeVersionFormValues,
    'policyPercentages' | 'policyRatios' | 'paidPercentages'
  >),
  policyPercentages: formData.getAll('policyPercentages[]') as string[],
  policyRatios: formData.getAll('policyRatios[]') as string[],
  paidPercentages: formData.getAll('paidPercentages[]') as string[]
})

export const save = async (
  state: TRegimeVersionFormState,
  formData: FormData
): Promise<TRegimeVersionFormState> => {
  const { company, actor } = await requireEditor()
  const values = getValues(formData)
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(
        withActor(journeyRegimeModel.update, actor),
        state,
        formData
      )
    : await handleFormAction(
        withActor(journeyRegimeModel.create, actor),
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

export const remove = async (
  _state: TRemoveRegimeVersionState,
  formData: FormData
): Promise<TRemoveRegimeVersionState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await journeyRegimeModel.remove(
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
