'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { standbyPeriodModel } from '@/models/standby-period/model'

import type { TRemovePeriodState } from './types'

export const removePeriod = async (
  _state: TRemovePeriodState,
  formData: FormData
): Promise<TRemovePeriodState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    await standbyPeriodModel.remove({
      id: formData.get('id') as string,
      companyId
    })
    refresh()
    return null
  })
}
