'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor, type TCompanySession } from '@/entry/session'
import { punchRecordModel } from '@/models/punch-record/model'

import type {
  TDisregardFormState,
  TPunchRecordActionState,
  TPunchRecordFormState,
  TPunchRecordFormValues
} from './types'

// The company and the actor come from the session, never from the client (#197)
const setTreatmentFields = (
  formData: FormData,
  companyId: string,
  { id, name }: TCompanySession['user']
): void => {
  formData.set('companyId', companyId)
  formData.set('actorId', id)
  formData.set('actorName', name)
}

export const savePunchRecord = async (
  state: TPunchRecordFormState,
  formData: FormData
): Promise<TPunchRecordFormState> => {
  const { company, user } = await requireEditor()
  const values = Object.fromEntries(formData) as TPunchRecordFormValues
  setTreatmentFields(formData, company.id, user)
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
  const { company, user } = await requireEditor()
  const reasonId = formData.get('reasonId')?.toString()
  setTreatmentFields(formData, company.id, user)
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
  const { company, user } = await requireEditor()
  return await handleAction(async () => {
    await punchRecordModel.restore({
      id: formData.get('id') as string,
      companyId: company.id,
      actorId: user.id,
      actorName: user.name
    })
    refresh()
    return null
  })
}

export const removePunchRecord = async (
  _state: TPunchRecordActionState,
  formData: FormData
): Promise<TPunchRecordActionState> => {
  const { company, user } = await requireEditor()
  return await handleAction(async () => {
    await punchRecordModel.removeIncluded({
      id: formData.get('id') as string,
      companyId: company.id,
      actorId: user.id,
      actorName: user.name
    })
    refresh()
    return null
  })
}
