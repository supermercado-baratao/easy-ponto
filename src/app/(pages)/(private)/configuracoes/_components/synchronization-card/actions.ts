'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { synchronizationModel } from '@/models/synchronization/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'

import type { TGenerateTokenState, TStartDateFormState } from './types'

export const saveStartDate = async (
  state: TStartDateFormState,
  formData: FormData
): Promise<TStartDateFormState> => {
  const { company } = await requireEditor()
  const syncStartDate = formData.get('syncStartDate')?.toString()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(synchronizationModel.saveStartDate, state, formData)
  if (success) refresh()
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : { syncStartDate }
  }
}

// The token is returned once, to be copied to the agent: only its hash is saved (#196)
export const generateToken = async (): Promise<TGenerateTokenState> => {
  const { company, user } = await requireEditor()
  return await handleAction(async () => {
    const token = await synchronizationTokenModel.generate({
      companyId: company.id,
      createdById: user.id
    })
    refresh()
    return token
  })
}
