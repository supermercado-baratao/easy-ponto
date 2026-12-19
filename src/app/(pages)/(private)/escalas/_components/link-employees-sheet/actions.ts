'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'

import type { TLinkEmployeesFormValues, TLinkEmployeesState } from './types'

export const linkEmployees = async (
  _state: TLinkEmployeesState,
  formData: FormData
): Promise<TLinkEmployeesState> => {
  const { company, actor } = await requireEditor()
  // The employees marked and their cycle days stay in the state of the sheet
  const values = Object.fromEntries(
    [...formData].filter(([key]) => !key.endsWith('[]'))
  ) as TLinkEmployeesFormValues
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    withActor(shiftAssignmentModel.createMany, actor),
    {},
    formData
  )
  const saved = result.success && result.data?.refused.length === 0
  if (saved) refresh()
  // React resets the form after the action, so the typed values come back as the defaults until it saves (#56)
  return { ...result, values: saved ? undefined : values }
}
