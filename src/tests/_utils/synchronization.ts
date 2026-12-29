import type {
  TDeviceCompany,
  TDeviceIdentifier,
  TDeviceUser
} from '@/models/device/types'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TSynchronizationRequestMessage } from '@/models/synchronization/types'
import { TEST_ACTOR } from '@/tests/_utils/audit'

import { mockDeviceAdapter } from './device-adapter'

export const SERIAL_NUMBER = '00000000000000042'

// Before any punch of the tests, so the start date never leaves one out
export const SYNC_START_DATE = '2000-01-01'

export const DEVICE_COMPANY: TDeviceCompany = {
  name: 'MERCADO DO RELOGIO',
  address: 'RUA DO RELOGIO, 1',
  cpf: '',
  tipoDoc: 1,
  cpfCnpj: '',
  cei: ''
}

// Like the iDClass, the device answers an NSR with the records from it on, that one included. A date gets
// the whole AFD, since the app cuts the records outside the period
const sliceAfd = (afd: string, initialNsr?: number): string =>
  initialNsr === undefined
    ? afd
    : afd
        .split('\n')
        .filter((line) => Number(line.slice(0, 9)) >= initialNsr)
        .join('\n')

export const startSynchronization = async (
  companyId: string,
  syncStartDate = SYNC_START_DATE
): Promise<void> => {
  await synchronizationModel.saveStartDate(
    { companyId, syncStartDate },
    TEST_ACTOR
  )
}

// The button's synchronization, which runs the steps of the agent against a mocked device
export const synchronizeDevice = async ({
  companyId,
  users = [],
  afd = '',
  company = DEVICE_COMPANY,
  serialNumber = SERIAL_NUMBER,
  identifier = 'pis',
  message
}: {
  companyId: string
  users?: TDeviceUser[]
  afd?: string
  company?: TDeviceCompany
  serialNumber?: string
  identifier?: TDeviceIdentifier
  message?: TSynchronizationRequestMessage
}): Promise<void> => {
  mockDeviceAdapter({
    loadUsers: async () => users,
    loadCompany: async () => company,
    loadSerialNumber: async () => serialNumber,
    loadIdentifier: async () => identifier,
    loadAfd: async ({ initialNsr }) => sliceAfd(afd, initialNsr)
  })
  await synchronizationModel.synchronize({
    companyId,
    origin: 'manual',
    message
  })
}
