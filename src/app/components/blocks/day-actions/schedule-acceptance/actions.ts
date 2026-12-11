'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { scheduleAcceptanceModel } from '@/models/schedule-acceptance/model'

import type {
  TRemoveScheduleAcceptanceState,
  TScheduleAcceptanceFormState
} from './types'

export const saveScheduleAcceptance = async (
  state: TScheduleAcceptanceFormState,
  formData: FormData
): Promise<TScheduleAcceptanceFormState> => {
  const { company } = await requireEditor()
  const note = formData.get('note')
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(scheduleAcceptanceModel.save, state, formData)
  if (success) refresh()
  // React resets the form after the action, so the typed note comes back as the default on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    note: success || typeof note !== 'string' ? undefined : note
  }
}

export const removeScheduleAcceptance = async (
  userId: string,
  date: string
): Promise<TRemoveScheduleAcceptanceState> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
    await scheduleAcceptanceModel.remove({
      companyId: company.id,
      userId,
      date
    })
    refresh()
    return null
  })
}
