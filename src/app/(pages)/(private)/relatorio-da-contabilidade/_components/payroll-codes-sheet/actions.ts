'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { payrollExportModel } from '@/models/payroll-export/model'

import type { TPayrollCodesFormState } from './types'

export const save = async (
  state: TPayrollCodesFormState,
  formData: FormData
): Promise<TPayrollCodesFormState> => {
  const { company, actor } = await requireEditor()
  const values = Object.fromEntries(formData) as Record<string, string>
  formData.set('companyId', company.id)
  const result = await handleFormAction(
    withActor(payrollExportModel.saveCodes, actor),
    state,
    formData
  )
  if (result.success) {
    refresh()
    return { ...result, values: undefined }
  }
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return { ...result, values }
}
