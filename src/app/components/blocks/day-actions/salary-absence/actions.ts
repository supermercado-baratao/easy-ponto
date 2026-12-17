'use server'

import { refresh } from 'next/cache'

import { handleAction, type TActionState } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import { salaryAbsenceModel } from '@/models/salary-absence/model'

export const createSalaryAbsence = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company, actor } = await requireEditor()
  return await handleAction(async () => {
    await salaryAbsenceModel.create(
      { companyId: company.id, userId, date },
      actor
    )
    refresh()
    return null
  })
}

export const removeSalaryAbsence = async (
  userId: string,
  date: string
): Promise<TActionState<null>> => {
  const { company, actor } = await requireEditor()
  return await handleAction(async () => {
    await salaryAbsenceModel.remove(
      { companyId: company.id, userId, date },
      actor
    )
    refresh()
    return null
  })
}
