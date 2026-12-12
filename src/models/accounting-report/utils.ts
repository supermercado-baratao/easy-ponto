import type { User } from '@/infra/database/types'
import type { THoursBankRow } from '@/models/hours-bank/types'
import type { TMinutesByPercentage } from '@/models/journey/types'
import { mergeByPercentage } from '@/models/journey/utils'

import type { TAccountingRow, TAccountingValues } from './types'

export const toAccountingRow = (
  row: THoursBankRow,
  user: Pick<User, 'cpf' | 'payrollNumber' | 'contractType'> | undefined
): TAccountingRow => ({
  userId: row.userId,
  name: row.name,
  cpf: user?.cpf ?? null,
  payrollNumber: user?.payrollNumber ?? null,
  contractType: user?.contractType ?? null,
  payable: row.payable,
  salaryAbsence: row.salaryAbsence,
  salaryAbsenceDays: row.salaryAbsenceDays,
  lostWeeklyRests: row.lostWeeklyRests,
  lostHolidays: row.lostHolidays,
  underFloor: row.underFloor,
  night: row.night,
  suppressedBreak: row.suppressedBreak,
  suppressedRest: row.suppressedRest,
  onCall: row.onCall,
  standby: row.standby,
  terminationDiscount: row.termination?.discount ?? 0,
  dismissalDate: row.termination?.date ?? null,
  dismissalReason: row.termination?.dismissalReason ?? null
})

export const sumAccountingRows = (
  rows: TAccountingValues[]
): TAccountingValues => ({
  payable: mergeByPercentage(...rows.map(({ payable }) => payable)),
  salaryAbsence: rows.reduce((total, row) => total + row.salaryAbsence, 0),
  salaryAbsenceDays: rows.reduce(
    (total, row) => total + row.salaryAbsenceDays,
    0
  ),
  lostWeeklyRests: rows.reduce((total, row) => total + row.lostWeeklyRests, 0),
  lostHolidays: rows.flatMap(({ lostHolidays }) => lostHolidays),
  underFloor: rows.reduce((total, row) => total + row.underFloor, 0),
  night: mergeByPercentage(...rows.map(({ night }) => night)),
  suppressedBreak: rows.reduce((total, row) => total + row.suppressedBreak, 0),
  suppressedRest: rows.reduce((total, row) => total + row.suppressedRest, 0),
  onCall: rows.reduce((total, row) => total + row.onCall, 0),
  standby: rows.reduce((total, row) => total + row.standby, 0),
  terminationDiscount: rows.reduce(
    (total, row) => total + row.terminationDiscount,
    0
  )
})

export const getPercentagesWithMinutes = (
  values: TMinutesByPercentage[]
): number[] =>
  [
    ...new Set(
      values.flatMap((items) =>
        items
          .filter(({ minutes }) => minutes > 0)
          .map(({ percentage }) => percentage)
      )
    )
  ].toSorted((a, b) => a - b)
