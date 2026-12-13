'use server'

import { refresh } from 'next/cache'

import { handleFormAction } from '@/entry/form-action'
import { getRequestClient } from '@/entry/request-client'
import { requireEmployee } from '@/entry/session'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'

import type { TAnswerFormState } from './types'

// The company, the employee and the browser come from the request, never from the form (#229)
export const answerTimeSheet = async (
  state: TAnswerFormState,
  formData: FormData
): Promise<TAnswerFormState> => {
  const comment = formData.get('comment')?.toString()
  const { companyId, user } = await requireEmployee()
  const client = await getRequestClient()
  formData.set('companyId', companyId)
  formData.set('userId', user.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      async (data) => {
        await timeSheetSignatureModel.answer(data, client)
      },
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
    values: success ? undefined : { comment }
  }
}
