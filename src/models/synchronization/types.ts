import type { TokenRequest } from 'ably'
import type { z } from 'zod'

import type {
  Company,
  Device,
  JustificationType,
  PunchReason,
  Synchronization
} from '@/infra/database/types'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import type { TLinkState } from '@/models/shift-assignment/utils'
import type {
  TReportPeriod,
  TTimeCardReportFormat
} from '@/models/time-card-report/types'

import type {
  TDeviceCompany,
  TDeviceConnection,
  TDeviceUser
} from '../device/types'
import type { scheduleChoiceSchema } from './schema'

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
  // The employees left out follow the default choice
  scheduleChoices?: Record<string, TScheduleChoice>
}

// The import saves nothing until every code and motive has a saved type or reason and every holiday
// of the report is registered
export type TUnresolvedImport = {
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name'>[]
  unknownMotives: TReportMotive[]
  reasons: Pick<PunchReason, 'id' | 'name' | 'inclusion' | 'disregard'>[]
  unknownHolidays: string[]
}

export type TScheduleChoiceKind = z.input<typeof scheduleChoiceSchema>['kind']

export type TScheduleChoice = z.input<typeof scheduleChoiceSchema>

export type TScheduleLink = TLinkState & {
  id: string
  shiftPatternName: string
  // The days adjusted on the link, which go with it when it is removed
  adjustedDays: number
}

export type TScheduleUser = {
  id: string
  name: string
  links: TScheduleLink[]
  followsReport: boolean
}

// The employees with the same schedule in the report and the same patterns, so one choice serves them all
export type TScheduleGroup = {
  key: string
  // One line for each group of weekdays with the same times, null without a schedule in the report
  reportSchedule: string[] | null
  currentPatterns: string[]
  defaultChoice: 'keep' | 'report'
  users: TScheduleUser[]
}

export type TReviewLink = {
  shiftPatternName: string
  startDate: string
  endDate: string | null
}

export type TImportReview = {
  // Tells the plan apart, so the import refuses to save one the editor didn't review
  token: string
  companyRegistration: { before: string | null; after: string } | null
  users: {
    id: string
    name: string
    changes: { field: string; before: string | null; after: string }[]
  }[]
  punches: {
    userId: string
    name: string
    created: number
    updated: number
    disregarded: number
    unchanged: number
    notFound: number
  }[]
  justifications: {
    created: TReviewJustification[]
    skipped: TReviewJustification[]
    unchanged: number
  }
  schedules: {
    created: { name: string; users: number }[]
    changes: {
      userId: string
      name: string
      link: TReviewLink
      ended: TReviewLink[]
      removed: (TReviewLink & { adjustedDays: number })[]
    }[]
    kept: number
  }
}

export type TReviewJustification = {
  name: string
  typeName: string
  startDate: string
  endDate: string
  startTime: number | null
  endTime: number | null
}

// The unresolved data comes alone in the first steps, and the review only once nothing is missing
export type TFileReview = {
  period: TReportPeriod
  employees: string[]
  ignoredEmployees: string[]
  unresolved: TUnresolvedImport | null
  scheduleGroups: TScheduleGroup[]
  review: TImportReview | null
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
