'use server'

import { refresh } from 'next/cache'

import { handleAction, type TActionState } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { deviceModel } from '@/models/device/model'

export const deactivateDevice = async (
  id: string
): Promise<TActionState<void>> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceModel.deactivate({ id, companyId: company.id }, actor)
  )
  if (result.success) refresh()
  return result
}

export const reactivateDevice = async (
  id: string
): Promise<TActionState<void>> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceModel.reactivate({ id, companyId: company.id }, actor)
  )
  if (result.success) refresh()
  return result
}
