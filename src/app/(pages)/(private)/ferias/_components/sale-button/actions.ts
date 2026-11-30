'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { vacationPlanModel } from '@/models/vacation-plan/model'

import type { TSaleState } from './types'

export const setSale = async (
  _state: TSaleState,
  formData: FormData
): Promise<TSaleState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await vacationPlanModel.setSale({
      companyId,
      userId: formData.get('userId') as string,
      acquisitionStart: formData.get('acquisitionStart') as string,
      sold: formData.get('sold') as string
    })
    refresh()
    return null
  })
}
