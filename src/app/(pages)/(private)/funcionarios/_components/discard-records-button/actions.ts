'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { recordRetentionModel } from '@/models/record-retention/model'

import type { TDiscardRecordsState } from './types'

export const discardRecords = async (
  _state: TDiscardRecordsState,
  formData: FormData
): Promise<TDiscardRecordsState> => {
  const { company, user } = await requireEditor()
  const result = await handleAction(async () => {
    await recordRetentionModel.discard({
      companyId: company.id,
      userId: formData.get('id') as string,
      discardedById: user.id
    })
    return null
  })
  if (result.success) refresh()
  return result
}
