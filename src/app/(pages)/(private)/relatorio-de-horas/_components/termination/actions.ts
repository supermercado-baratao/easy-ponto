'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { hoursBankModel } from '@/models/hours-bank/model'

import type { TTerminationState } from './types'

const runTerminationAction = async (
  action: typeof hoursBankModel.recalculateTermination,
  formData: FormData
): Promise<TTerminationState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await action(
      {
        companyId,
        userId: formData.get('userId') as string,
        date: formData.get('date') as string
      },
      actor
    )
    refresh()
    return null
  })
}

export const recalculateTermination = async (
  _state: TTerminationState,
  formData: FormData
): Promise<TTerminationState> =>
  await runTerminationAction(hoursBankModel.recalculateTermination, formData)

export const keepTermination = async (
  _state: TTerminationState,
  formData: FormData
): Promise<TTerminationState> =>
  await runTerminationAction(hoursBankModel.keepTermination, formData)
