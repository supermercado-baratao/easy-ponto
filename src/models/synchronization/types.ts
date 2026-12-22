import type { TokenRequest } from 'ably'

import type {
  Company,
  Device,
  JustificationType,
  PunchReason,
  Synchronization
} from '@/infra/database/types'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import type { TTimeCardReportFormat } from '@/models/time-card-report/types'

import type {
  TDeviceCompany,
  TDeviceConnection,
  TDeviceUser
} from '../device/types'

export type TCompanySynchronizationParams = {
  companyId: string
}

export type TParsedAfdRecord = {
  nsr: number
  registrationType: string
  date: string
  time: string
  pis: string
  hexadecimalCheckDigit: string
}

// Type 5 of the AFD: the operation is I (included), A (changed) or E (removed)
export type TParsedAfdEmployeeRecord = {
  nsr: number
  operation: string
  pis: string
  name: string
}

export type TCodeResolutions = Record<string, string>

// The key groups the spellings of a motive, and the motive is the one shown
export type TReportMotive = {
  treatment: TPunchTreatment
  key: string
  motive: string
}

export type TMotiveResolutions = Partial<
  Record<TPunchTreatment, Record<string, string>>
>

export type TFileSynchronizationParams = {
  file: File
  format: TTimeCardReportFormat
  company: Company
  // The member who imports, from the session, since the punch history names them (#197)
  actor: { id: string; name: string }
  resolutions?: TCodeResolutions
  motiveResolutions?: TMotiveResolutions
}

// The import saves nothing until every code and motive has a saved type or reason and every holiday
// of the report is registered
export type TUnresolvedImport = {
  status: 'unresolved'
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name'>[]
  unknownMotives: TReportMotive[]
  reasons: Pick<PunchReason, 'id' | 'name' | 'inclusion' | 'disregard'>[]
  unknownHolidays: string[]
}

export type TFileImportResult =
  | TUnresolvedImport
  | {
      status: 'imported'
      company: Company
      skippedJustifications: number
      skippedDisregards: number
    }

export type TAfdSequenceRecord = {
  nsr: number
  line: string
}

// A file brings the AFD the agent couldn't read, so only the other origins say the agent is working (#207)
export type TSynchronizationOrigin = 'automatic' | 'manual' | 'file'

export type TSynchronizationStatus = 'running' | 'succeeded' | 'failed'

// New punches continue from the NSR marker, and a period reads the AFD again from its start date (#206)
export type TSynchronizationRequest =
  { kind: 'new' } | { kind: 'period'; start: string; end: string }

// What the app publishes to the agent: never personal data, since it goes through Ably (#206)
export type TSynchronizationRequestMessage = {
  requestId: string
  request: TSynchronizationRequest
}

export type TAgentCheck = {
  companyName: string
}

// Without Ably the app can't reach the agent, so only its last contact tells whether it works (#309)
export type TAgentConnectionTest = {
  hasToken: boolean
  isRealtimeConfigured: boolean
  isConnected: boolean | null
  lastContactAt: Date | null
}

// The agent doesn't know its company, so the app names the channel its token listens to
export type TRealtimeToken = {
  channel: string
  tokenRequest: TokenRequest
}

export type TSynchronizationPeriod = { start: string; end: string }

// The first synchronization reads the AFD from the start date, and the next ones from the last NSR
export type TSynchronizationStart = {
  id: string
  connection: TDeviceConnection
  from: { nsr: number } | { date: string }
}

export type TSynchronizationDevice = {
  serialNumber: string
  company: TDeviceCompany
  users: TDeviceUser[]
}

export type TSynchronizationFailure = {
  message: string
  action: string
}

export type TSynchronizationClient = {
  start: (
    message?: TSynchronizationRequestMessage
  ) => Promise<TSynchronizationStart>
  sendDevice: (id: string, device: TSynchronizationDevice) => Promise<void>
  sendRecords: (id: string, afd: string) => Promise<void>
  finish: (id: string) => Promise<void>
  fail: (id: string, failure: TSynchronizationFailure) => Promise<void>
}

export type TCompanyDevices = {
  devices: Pick<
    Device,
    'id' | 'model' | 'serialNumber' | 'lastNsr' | 'replacedAt'
  >[]
  currentDeviceId: string | null
  pendingSerialNumber: string | null
}

export type TAfdFileImportResult = {
  savedRecords: number
}

export type TSynchronizationSummary = {
  last: Synchronization | null
  lastSucceededAt: Date | null
}
