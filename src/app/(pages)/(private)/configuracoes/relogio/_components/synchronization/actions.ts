'use server'

import { refresh } from 'next/cache'

import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { handleAction } from '@/entry/action'
import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { deviceCommandModel } from '@/models/device-command/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'

import type {
  TAfdImportStepState,
  TAgentConnectionTestState,
  TDevicesState,
  TDeviceSwapState,
  TFinishAfdImportState,
  TGenerateTokenState,
  TStartAfdImportState,
  TStartDateFormState
} from './types'

export const saveStartDate = async (
  state: TStartDateFormState,
  formData: FormData
): Promise<TStartDateFormState> => {
  const { company, actor } = await requireEditor()
  const syncStartDate = formData.get('syncStartDate')?.toString()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(
      withActor(synchronizationModel.saveStartDate, actor),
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
    values: success ? undefined : { syncStartDate }
  }
}

// The token is returned once, to be copied to the agent: only its hash is saved (#196)
export const generateToken = async (): Promise<TGenerateTokenState> => {
  const { company, user } = await requireEditor()
  return await handleAction(async () => {
    const token = await synchronizationTokenModel.generate({
      companyId: company.id,
      createdById: user.id
    })
    refresh()
    return token
  })
}

export const testAgentConnection =
  async (): Promise<TAgentConnectionTestState> => {
    const { company } = await requireEditor()
    return await handleAction(async () => {
      const result = await synchronizationModel.testAgentConnection({
        companyId: company.id
      })
      // The status at the top and the row show the last contact the test just read
      refresh()
      return result
    })
  }

// The dialog asks for the devices when it opens, since the agent may have saved one after the page loaded
export const findDevices = async (): Promise<TDevicesState> => {
  const { company } = await requireEditor()
  return await handleAction(
    async () => await synchronizationModel.findDevices(company.id)
  )
}

export const confirmDeviceSwap = async (): Promise<TDeviceSwapState> => {
  const { company } = await requireEditor()
  const result = await handleAction(async () => {
    await synchronizationModel.confirmDeviceSwap({ companyId: company.id })
    return null
  })
  if (result.success) refresh()
  return result
}

export const rejectDeviceSwap = async (): Promise<TDeviceSwapState> => {
  const { company } = await requireEditor()
  const result = await handleAction(async () => {
    await synchronizationModel.rejectDeviceSwap({ companyId: company.id })
    return null
  })
  if (result.success) refresh()
  return result
}

// The browser sends the file in batches, like the agent, so a file over the 4.5 MB body limit of Vercel
// still arrives (#207)
export const startAfdImport = async (
  serialNumber: string
): Promise<TStartAfdImportState> => {
  const { company } = await requireEditor()
  return await handleAction(
    async () =>
      await synchronizationModel.startAfdFile({
        companyId: company.id,
        serialNumber
      })
  )
}

export const sendAfdRecords = async (
  id: string,
  afd: string
): Promise<TAfdImportStepState> => {
  const { company } = await requireEditor()
  return await handleAction(
    async () =>
      await synchronizationModel.receiveRecords({
        id,
        companyId: company.id,
        afd
      })
  )
}

export const finishAfdImport = async (
  id: string
): Promise<TFinishAfdImportState> => {
  const { company } = await requireEditor()
  const result = await handleAction(
    async () =>
      await synchronizationModel.finishAfdFile({ id, companyId: company.id })
  )
  refresh()
  return result
}

// A batch the model refused already failed the import, so this only ends one the browser couldn't send
export const failAfdImport = async (
  id: string
): Promise<TAfdImportStepState> => {
  const { company } = await requireEditor()
  const result = await handleAction(
    async () =>
      await synchronizationModel.fail({
        id,
        companyId: company.id,
        failure: {
          message: 'O envio do arquivo foi interrompido.',
          action:
            'As partes já enviadas foram salvas. Importe o arquivo de novo: as batidas salvas são ignoradas.'
        }
      })
  )
  refresh()
  return result
}

// The agent sets the time of the store when it runs the command, not the one of the request (#231)
export const setDeviceDatetime = async (): Promise<TDeviceCommandState> => {
  const { company, actor } = await requireEditor()
  const result = await handleAction(
    async () =>
      await deviceCommandModel.requestSetDatetime(
        { companyId: company.id },
        actor
      )
  )
  if (result.success) refresh()
  return result
}
