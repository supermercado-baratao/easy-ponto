'use server'

import { refresh } from 'next/cache'

import { handleAction, type TActionState } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { ungrantedBreakModel } from '@/models/ungranted-break/model'

export const markUngrantedBreak = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
    await ungrantedBreakModel.mark({ companyId: company.id, userId, date })
    refresh()
    return null
  })
}

export const unmarkUngrantedBreak = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
    await ungrantedBreakModel.unmark({ companyId: company.id, userId, date })
    refresh()
    return null
  })
}
