'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import type { TAuditActor } from '@/models/audit-event/utils'
import { hoursBankModel } from '@/models/hours-bank/model'

import type { TClosingState } from './types'

const runClosingAction = async (
  action: (companyId: string, actor: TAuditActor) => Promise<unknown>
): Promise<TClosingState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await action(companyId, actor)
    refresh()
    return null
  })
}

export const closePeriod = async (
  _state: TClosingState,
  formData: FormData
): Promise<TClosingState> =>
  await runClosingAction(
    async (companyId, actor) =>
      await hoursBankModel.close(
        {
          companyId,
          initialDate: formData.get('initialDate') as string,
          finalDate: formData.get('finalDate') as string
        },
        actor
      )
  )

export const reopenPeriod = async (
  _state: TClosingState,
  formData: FormData
): Promise<TClosingState> =>
  await runClosingAction(
    async (companyId, actor) =>
      await hoursBankModel.reopen(
        {
          id: formData.get('id') as string,
          companyId
        },
        actor
      )
  )
