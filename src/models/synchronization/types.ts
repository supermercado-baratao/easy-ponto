import type { TokenRequest } from 'ably'
import type { z } from 'zod'

import type {
  Company,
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
  TDeviceIdentifier,
  TDeviceSummary,
  TDeviceUser
} from '../device/types'
import type { scheduleChoiceSchema } from './schema'

export type TCompanySynchronizationParams = {
  companyId: string
  deviceId?: string
}

export type TParsedAfdRecord = {
  nsr: number
  registrationType: string
  // YYYY-MM-DD and HH:mm, whatever the layout
  date: string
  time: string
  // The old layout has the PIS and the one of Portaria 671 the CPF (#340)
  pis: string | null
  cpf: string | null
  hexadecimalCheckDigit: string
}

// Type 5 of the AFD: the operation is I (included), A (changed) or E (removed)
export type TParsedAfdEmployeeRecord = {
  nsr: number
  operation: string
  pis: string | null
  cpf: string | null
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
  // The reason chosen for each punch of a possible clock failure, by the id of the punch (#343)
  punchReasons?: Record<string, string>
  // The ids of the punches and the justifications the editor leaves out
  leftOut?: string[]
}

// The import saves nothing until every code and motive has a saved type or reason and every holiday
// of the report is registered
// How much of the report a code covers, so the editor can tell what it is (#361)
export type TCodeUse = {
  days: number
  examples: { name: string; date: string }[]
}

export type TUnresolvedImport = {
  codeUses: Record<string, TCodeUse>
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name' | 'effect'>[]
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

// A stretch of the report in which the employee kept the same times (#345)
export type TScheduleSuggestion = {
  // The same in every step, since it depends only on the report
  id: string
  startDate: string
  endDate: string | null
  description: string[]
  weeks: number
  matchedDays: number
  totalDays: number
  isClear: boolean
  // The closest pattern of the app
  similar: { shiftPatternId: string; daysOff: number[] } | null
  // The times of the punches fit a new pattern
  canCreate: boolean
}

export type TScheduleUser = {
  id: string
  name: string
  links: TScheduleLink[]
  followsReport: boolean
  suggestions: TScheduleSuggestion[]
  // Null while the punches follow the schedule of the report
  reportMismatch: { matchedDays: number; totalDays: number } | null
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

export type TCheckedPunch = {
  id: string
  userId: string
  name: string
  datetime: Date
  reason: string | null
  isSaved: boolean
  // A punch treated by hand counts for the gap, but keeps its reason
  canChange: boolean
}

// What the editor may want to look at before the import. Nothing in it changes without a choice (#343)
export type TPunchCheck = {
  gaps: {
    id: string
    date: string
    start: Date
    end: Date
    punches: TCheckedPunch[]
  }[]
  nearby: {
    id: string
    name: string
    date: string
    datetime: Date
    others: Date[]
  }[]
  oddDays: {
    userId: string
    name: string
    date: string
    // Only a punch the import would create has an id, since only it can be left out
    punches: { id: string | null; datetime: Date }[]
  }[]
  justifiedDays: {
    id: string
    justification: TReviewJustification
    days: { date: string; times: Date[] }[]
  }[]
  // The justifications of an earlier import whose times change to the ones of the schedule of the date (#344)
  corrections: { id: string; justification: TReviewJustification }[]
  // Included by an earlier import and gone from this report
  missing: {
    id: string
    userId: string
    name: string
    // The day of the journey, the one before for a punch after midnight
    date: string
    datetime: Date
    reason: string | null
  }[]
}

export type TReviewLink = {
  shiftPatternName: string
  startDate: string
  endDate: string | null
}

export type TImportReview = {
  // Tells the plan apart, so the import refuses to save one the editor didn't review
  token: string
  // The created punches with a reason other than the report's
  chosenReasons: number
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
    closed: number
    leftOut: number
  }[]
  justifications: {
    created: TReviewJustification[]
    corrected: TReviewJustification[]
    skipped: TReviewJustification[]
    leftOut: TReviewJustification[]
    // The corrections in a closed hours bank period
    closed: TReviewJustification[]
    // Of a shift the schedule of the date doesn't have, saved with the times of the report
    withoutShift: TReviewJustification[]
    unchanged: number
  }
  schedules: {
    created: { name: string; users: number }[]
    changes: {
      userId: string
      name: string
      links: TReviewLink[]
      ended: TReviewLink[]
      // What is left of the links a period cuts (#345)
      changed: (TReviewLink & {
        pieces: Pick<TReviewLink, 'startDate' | 'endDate'>[]
      })[]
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
  // Only of a correction
  previousTimes: { startTime: number; endTime: number } | null
}

// The unresolved data comes alone in the first steps, and the review only once nothing is missing
export type TFileReview = {
  period: TReportPeriod
  employees: string[]
  ignoredEmployees: string[]
  unresolved: TUnresolvedImport | null
  scheduleGroups: TScheduleGroup[]
  // Null without anything to check
  check: TPunchCheck | null
  // The days still with an odd number of punches after the choices. A synchronization may change it at any time
  // without changing the import, so it stays out of the review and its token
  oddDays: number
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
  // Without them, every active device is read (#346)
  deviceIds?: string[]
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
  // An agent before #340 doesn't say it
  identifier?: TDeviceIdentifier
}

export type TSynchronizationFailure = {
  message: string
  action: string
}

export type TSynchronizationRunDevice = { id: string; name: string }

export type TSynchronizationClient = {
  findDevices: () => Promise<TSynchronizationRunDevice[]>
  start: (
    message: Partial<TSynchronizationRequestMessage> & { deviceId: string }
  ) => Promise<TSynchronizationStart>
  sendDevice: (id: string, device: TSynchronizationDevice) => Promise<void>
  sendRecords: (id: string, afd: string) => Promise<void>
  finish: (id: string) => Promise<void>
  fail: (id: string, failure: TSynchronizationFailure) => Promise<void>
}

export type TAfdFileImportResult = {
  savedRecords: number
}

export type TSynchronizationSummary = {
  last: Synchronization | null
  lastSucceededAt: Date | null
}

export type TSynchronizationStatusSummary = TSynchronizationSummary & {
  device: TDeviceSummary
}
