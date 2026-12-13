'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'

import type { TSendSignatureState } from './types'

export const sendTimeSheetSignature = async (
  _state: TSendSignatureState,
  formData: FormData
): Promise<TSendSignatureState> => {
  const { company, actor } = await requireEditor()
  return await handleAction(async () => {
    const result = await timeSheetSignatureModel.send(
      {
        companyId: company.id,
        month: formData.get('month')?.toString() ?? '',
        userIds: formData.getAll('userIds[]').map(String)
      },
      actor
    )
    refresh()
    return result
  })
}
