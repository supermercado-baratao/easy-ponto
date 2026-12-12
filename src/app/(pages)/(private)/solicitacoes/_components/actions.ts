'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { employeeRequestModel } from '@/models/employee-request/model'

import type { TApproveRequestState, TRefuseRequestFormState } from './types'

export const approveEmployeeRequest = async (
  id: string
): Promise<TApproveRequestState> => {
  const { company, actor } = await requireEditor()
  return await handleAction(async () => {
    await employeeRequestModel.approve({ id, companyId: company.id }, actor)
    refresh()
    return null
  })
}

export const refuseEmployeeRequest = async (
  state: TRefuseRequestFormState,
  formData: FormData
): Promise<TRefuseRequestFormState> => {
  const { company, actor } = await requireEditor()
  const reviewNote = formData.get('reviewNote')
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(employeeRequestModel.refuse, actor),
      state,
      formData
    )
  if (success) refresh()
  // React resets the form after the action, so the typed reason comes back as the default on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    reviewNote:
      success || typeof reviewNote !== 'string' ? undefined : reviewNote
  }
}
