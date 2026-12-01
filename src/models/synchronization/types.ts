import type {
  Company,
  DeviceCredentials,
  JustificationType,
  PunchReason
} from '@/infra/database/types'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import type { TTimeCardReportFormat } from '@/models/time-card-report/types'

import type { TAfdQuery } from '../device/types'

export type TCompanySynchronizationParams = {
  companyId: string
  credentials: DeviceCredentials | null
}

export type TUserSynchronizationParams = {
  companyId: string
  credentials: DeviceCredentials | null
}

export type TAfdSynchronizationParams = {
  params: TAfdQuery
  credentials: DeviceCredentials | null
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
  credentials: DeviceCredentials | null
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
