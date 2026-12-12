'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { hoursBankModel } from '@/models/hours-bank/model'

import type { TStartBankState } from './types'

export const startBank = async (
  state: TStartBankState,
  formData: FormData
): Promise<TStartBankState> => {
  const { company, actor } = await requireEditor()
  const date = formData.get('date') as string
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(hoursBankModel.start, actor),
      state,
      formData
    )
  if (success) refresh()
  return { success, errors, fatalError, message, action, date }
}
