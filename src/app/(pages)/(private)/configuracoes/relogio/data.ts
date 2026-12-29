import { requireEditor } from '@/entry/session'
import type { Synchronization } from '@/infra/database/types'
import { deviceModel } from '@/models/device/model'
import type { TDeviceSummary } from '@/models/device/types'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { synchronizationModel } from '@/models/synchronization/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'
import { userModel } from '@/models/user/model'
import { isInactiveUser } from '@/models/user/utils'

import {
  getAgentState,
  getNextAutomaticRun,
  type TDeviceState
} from '../_components/utils'

type TDeviceSettingsData = {
  devices: TDeviceSummary[]
  // Only of the active devices
  states: TDeviceState[]
  token: TSynchronizationTokenSummary | null
  history: Synchronization[]
  nextRun: Date | null
  datetimeCommands: TDeviceCommandSummary[]
  // Only read while a swap waits for an answer
  usersWithoutCpf: string[]
}

export const getDeviceSettingsData = async (): Promise<TDeviceSettingsData> => {
  const {
    company: { id: companyId }
  } = await requireEditor()
  const [devices, token, history, statuses, datetimeCommands] =
    await Promise.all([
      deviceModel.findSummaries(companyId),
      synchronizationTokenModel.findSummary(companyId),
      synchronizationModel.findHistory(companyId),
      synchronizationModel.findStatuses(companyId),
      deviceCommandModel.findLatestDatetime(companyId)
    ])
  const users = devices.some(({ pendingSerialNumber }) => pendingSerialNumber)
    ? await userModel.findManyByCompanyId(companyId)
    : []
  const now = new Date()
  return {
    devices: devices.toSorted(
      (a, b) =>
        Number(a.deactivatedAt !== null) - Number(b.deactivatedAt !== null)
    ),
    states: statuses.map((status) => ({
      status,
      state: getAgentState({
        hasToken: !!token,
        status,
        since: status.device.activatedAt,
        now
      })
    })),
    token,
    history,
    nextRun: getNextAutomaticRun(history),
    datetimeCommands,
    usersWithoutCpf: users
      .filter((user) => user.cpf === null && !isInactiveUser(user))
      .map(({ name }) => name)
  }
}
