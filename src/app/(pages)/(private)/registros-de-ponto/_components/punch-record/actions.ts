'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { punchRecordModel } from '@/models/punch-record/model'

import type {
  TDisregardFormState,
  TPunchRecordActionState,
  TPunchRecordFormState,
  TPunchRecordFormValues
} from './types'

export const savePunchRecord = async (
  state: TPunchRecordFormState,
  formData: FormData
): Promise<TPunchRecordFormState> => {
  const { company } = await requireEditor()
  const values = Object.fromEntries(formData) as TPunchRecordFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(punchRecordModel.updateIncluded, state, formData)
    : await handleFormAction(punchRecordModel.include, state, formData)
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

export const disregardPunchRecord = async (
  state: TDisregardFormState,
  formData: FormData
): Promise<TDisregardFormState> => {
  const { company } = await requireEditor()
  const reasonId = formData.get('reasonId')?.toString()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(punchRecordModel.disregard, state, formData)
  if (success) refresh()
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : { reasonId }
  }
}

export const restorePunchRecord = async (
  _state: TPunchRecordActionState,
  formData: FormData
): Promise<TPunchRecordActionState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await punchRecordModel.restore({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}

export const removePunchRecord = async (
  _state: TPunchRecordActionState,
  formData: FormData
): Promise<TPunchRecordActionState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await punchRecordModel.removeIncluded({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}
