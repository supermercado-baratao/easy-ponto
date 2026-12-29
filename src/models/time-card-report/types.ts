import type { Company, PunchRecord, User } from '@/infra/database/types'

import type { TIME_CARD_REPORT_FORMATS, TWeekdayTimeFieldName } from './utils'

export type TTimeCardReportFormat = (typeof TIME_CARD_REPORT_FORMATS)[number]

export type TReportPeriod = {
  startDate: string
  endDate: string
}

export type TReportCompany = Pick<Company, 'name' | 'cpfCnpj' | 'registration'>

// A field the report doesn't print is undefined, so the import keeps the saved value
export type TReportUser = Pick<User, 'name'> &
  Partial<
    Pick<
      User,
      | 'department'
      | 'position'
      | 'admissionDate'
      | 'payrollNumber'
      | 'cpf'
      | 'registration'
    >
  >

// The reason is the source system's motive for a punch it included, null for a punch of the device
export type TReportPunchRecord = Pick<
  PunchRecord,
  'afdDatetime' | 'datetime'
> & {
  userName: string
  reason: string | null
}

export type TReportDisregardedRecord = {
  userName: string
  datetime: Date
  reason: string | null
}

export type TReportSchedule = Partial<Record<TWeekdayTimeFieldName, string>> & {
  userName: string
  startDate: string
}

// A shift of the day by its position among the ones of the report's schedule. The report has no history of the
// schedules, so its times may not be the ones of the date (#344)
export type TReportShift = { index: number; count: number }

export type TReportJustification = {
  userName: string
  code: string
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  // Null for the whole day
  shift: TReportShift | null
}

// The report has no PIS, the key of the device users, so its employees are named in it and the import matches them by CPF, or by name without one
export type TTimeCardReport = {
  period: TReportPeriod
  company: TReportCompany
  users: TReportUser[]
  punchRecords: TReportPunchRecord[]
  disregardedRecords: TReportDisregardedRecord[]
  schedules: TReportSchedule[]
  justifications: TReportJustification[]
  holidays: string[]
}

export type TTimeCardReportAdapter = {
  read: (file: File) => Promise<TTimeCardReport>
}
