import { requireEditor } from '@/entry/session'
import type { Synchronization } from '@/infra/database/types'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { synchronizationModel } from '@/models/synchronization/model'
import type {
  TCompanyDevices,
  TSynchronizationSummary
} from '@/models/synchronization/types'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'
import { userModel } from '@/models/user/model'
import { isInactiveUser } from '@/models/user/utils'

import {
  getAgentState,
  getNextAutomaticRun,
  type TAgentState
} from '../_components/utils'
import type { TDeviceFormValues } from './_components/device-form/types'

type TSynchronizationData = {
  syncStartDate: string | null
  devices: TCompanyDevices
  token: TSynchronizationTokenSummary | null
  history: Synchronization[]
  status: TSynchronizationSummary
  agentState: TAgentState
  nextRun: Date | null
  datetimeCommand: TDeviceCommandSummary | null
  // Only read while a swap waits for an answer
  usersWithoutCpf: string[]
}

type TDeviceSettingsData = {
  deviceCredentials: TDeviceFormValues | null
  synchronization: TSynchronizationData | null
}

export const getDeviceSettingsData = async (): Promise<TDeviceSettingsData> => {
  const {
    company: { id: companyId, deviceCredentials }
  } = await requireEditor()
  if (!deviceCredentials)
    return { deviceCredentials: null, synchronization: null }

  const [devices, token, history, status, datetimeCommand] = await Promise.all([
    synchronizationModel.findDevices(companyId),
    synchronizationTokenModel.findSummary(companyId),
    synchronizationModel.findHistory(companyId),
    synchronizationModel.findStatus(companyId),
    deviceCommandModel.findLatestDatetime(companyId)
  ])
  const users = devices.pendingSerialNumber
    ? await userModel.findManyByCompanyId(companyId)
    : []
  const currentDevice = devices.devices.find(
    ({ id }) => id === devices.currentDeviceId
  )
  return {
    deviceCredentials: {
      model: deviceCredentials.model,
      ip: deviceCredentials.ip,
      login: deviceCredentials.login,
      serialNumber: currentDevice?.serialNumber ?? null,
      updatedAt: deviceCredentials.updatedAt
    },
    synchronization: {
      syncStartDate: deviceCredentials.syncStartDate,
      devices,
      token,
      history,
      status,
      agentState: getAgentState({
        hasToken: !!token,
        status,
        since: deviceCredentials.createdAt,
        now: new Date()
      }),
      nextRun: getNextAutomaticRun(history),
      datetimeCommand,
      usersWithoutCpf: users
        .filter((user) => user.cpf === null && !isInactiveUser(user))
        .map(({ name }) => name)
    }
  }
}
