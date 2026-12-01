'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { punchReasonModel } from '@/models/punch-reason/model'

import type { TRemovePunchReasonState } from './types'

export const removePunchReason = async (
  _state: TRemovePunchReasonState,
  formData: FormData
): Promise<TRemovePunchReasonState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await punchReasonModel.remove({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}
