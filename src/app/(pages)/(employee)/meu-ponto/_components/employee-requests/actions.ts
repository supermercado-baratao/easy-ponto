'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEmployee } from '@/entry/session'
import { employeeRequestModel } from '@/models/employee-request/model'

import type {
  TAbsenceJustificationFormState,
  TAbsenceJustificationFormValues,
  TCancelRequestState,
  TPunchInclusionFormState,
  TPunchInclusionFormValues,
  TRestSwapFormState,
  TRestSwapFormValues
} from './types'

// The company and the employee come from the session, never from the form (#227)
const setEmployee = async (formData: FormData): Promise<void> => {
  const { companyId, user } = await requireEmployee()
  formData.set('companyId', companyId)
  formData.set('userId', user.id)
}

export const requestPunchInclusion = async (
  state: TPunchInclusionFormState,
  formData: FormData
): Promise<TPunchInclusionFormState> => {
  const values = Object.fromEntries(formData) as TPunchInclusionFormValues
  await setEmployee(formData)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      employeeRequestModel.requestPunchInclusion,
      state,
      formData
    )
  if (success) refresh()
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : values
  }
}

export const requestAbsenceJustification = async (
  state: TAbsenceJustificationFormState,
  formData: FormData
): Promise<TAbsenceJustificationFormState> => {
  const values = Object.fromEntries(formData) as TAbsenceJustificationFormValues
  await setEmployee(formData)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      employeeRequestModel.requestAbsenceJustification,
      state,
      formData
    )
  if (success) refresh()
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : values
  }
}

export const requestRestSwap = async (
  state: TRestSwapFormState,
  formData: FormData
): Promise<TRestSwapFormState> => {
  const values = Object.fromEntries(formData) as TRestSwapFormValues
  await setEmployee(formData)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      employeeRequestModel.requestRestSwap,
      state,
      formData
    )
  if (success) refresh()
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : values
  }
}

export const cancelEmployeeRequest = async (
  id: string
): Promise<TCancelRequestState> => {
  const { companyId, user } = await requireEmployee()
  return await handleAction(async () => {
    await employeeRequestModel.cancel({ id, companyId, userId: user.id })
    refresh()
    return null
  })
}
