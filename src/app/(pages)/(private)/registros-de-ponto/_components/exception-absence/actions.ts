'use server'

import { refresh } from 'next/cache'

import { handleAction, type TActionState } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { exceptionAbsenceModel } from '@/models/exception-absence/model'

export const createExceptionAbsence = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
    await exceptionAbsenceModel.create({ companyId: company.id, userId, date })
    refresh()
    return null
  })
}

export const removeExceptionAbsence = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company } = await requireEditor()
  return await handleAction(async () => {
    await exceptionAbsenceModel.remove({ companyId: company.id, userId, date })
    refresh()
    return null
  })
}
