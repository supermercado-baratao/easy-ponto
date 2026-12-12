'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { collectiveVacationModel } from '@/models/collective-vacation/model'

import type { TRemoveCollectiveVacationState } from './types'

export const removeCollectiveVacation = async (
  _state: TRemoveCollectiveVacationState,
  formData: FormData
): Promise<TRemoveCollectiveVacationState> => {
  const {
    company: { id: companyId },
    actor
  } = await requireEditor()
  return await handleAction(async () => {
    await collectiveVacationModel.remove(
      { id: formData.get('id') as string, companyId },
      actor
    )
    refresh()
    return null
  })
}
