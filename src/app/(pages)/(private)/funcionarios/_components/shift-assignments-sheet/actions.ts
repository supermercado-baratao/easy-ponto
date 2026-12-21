'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'

import type {
  TRemoveState,
  TShiftAssignmentFormState,
  TShiftAssignmentFormValues,
  TStageState
} from './types'

export const save = async (
  state: TShiftAssignmentFormState,
  formData: FormData
): Promise<TShiftAssignmentFormState> => {
  const { company, actor } = await requireEditor()
  const values = {
    ...Object.fromEntries(formData),
    daysOff: formData.getAll('daysOff[]').join(',')
  } as TShiftAssignmentFormValues
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } = formData.get('id')
    ? await handleFormAction(
        withActor(shiftAssignmentModel.update, actor),
        state,
        formData
      )
    : await handleFormAction(
        withActor(shiftAssignmentModel.create, actor),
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

export const saveStage = async (
  state: TStageState,
  formData: FormData
): Promise<TStageState> => {
  const { company, actor } = await requireEditor()
  const values = {
    month: String(formData.get('month') ?? ''),
    stage: String(formData.get('stage') ?? '')
  }
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(shiftAssignmentModel.saveStage, actor),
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

export const removeStage = async (
  _state: TRemoveState,
  formData: FormData
): Promise<TRemoveState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await shiftAssignmentModel.removeStage(
      { id: formData.get('id') as string, companyId },
      actor
    )
    refresh()
    return null
  })
}

export const remove = async (
  _state: TRemoveState,
  formData: FormData
): Promise<TRemoveState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await shiftAssignmentModel.remove(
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
