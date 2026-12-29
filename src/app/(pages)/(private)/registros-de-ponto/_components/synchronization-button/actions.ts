'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { synchronizationModel } from '@/models/synchronization/model'

import type {
  TSynchronizationProgressState,
  TSynchronizationRequestState,
  TSynchronizationRequestValues
} from './types'

export const requestSynchronization = async (
  state: TSynchronizationRequestState,
  formData: FormData
): Promise<TSynchronizationRequestState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  const values = Object.fromEntries(formData) as TSynchronizationRequestValues
  const result = await handleFormAction(
    async (input: TSynchronizationRequestValues) =>
      await synchronizationModel.request({ ...input, companyId }),
    state,
    formData
  )
  // React resets the form after the action, so the typed values come back as the defaults on an error (#56)
  return { ...result, values: result.success ? undefined : values }
}

// A read, but the client follows the run the agent started, so it calls it until the run ends (#206)
export const checkSynchronization = async (
  requestId: string
): Promise<TSynchronizationProgressState> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  return await handleAction(async () => {
    const synchronizations = await synchronizationModel.findRequest({
      companyId,
      requestId
    })
    if (synchronizations.some(({ status }) => status !== 'running')) refresh()
    return synchronizations.map(
      ({ deviceId, status, savedRecords, errorMessage, errorAction }) => ({
        deviceId,
        status,
        savedRecords,
        errorMessage,
        errorAction
      })
    )
  })
}
