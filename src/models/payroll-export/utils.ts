import type { PayrollEventCode } from '@/infra/database/types'
import type {
  TAccountingRow,
  TAccountingValues
} from '@/models/accounting-report/types'
import { getPercentageMinutes } from '@/models/journey/utils'

import type {
  TPayrollEntry,
  TPayrollEvent,
  TPayrollEventReference,
  TPayrollEventUnit,
  TPayrollExportFormat,
  TPayrollExportIssues
} from './types'

export const PAYROLL_EXPORT_FORMATS = ['generic-spreadsheet'] as const

export const DEFAULT_PAYROLL_EXPORT_FORMAT: TPayrollExportFormat =
  'generic-spreadsheet'

export const PAYROLL_EXPORT_FORMAT_LABELS: Record<
  TPayrollExportFormat,
  string
> = {
  'generic-spreadsheet': 'Planilha genérica'
}

// In the order of the columns of the accounting report, which the codes sheet and the file follow
export const PAYROLL_EVENTS = [
  'payable',
  'salary-absence',
  'salary-absence-days',
  'lost-weekly-rests',
  'lost-holidays',
  'under-floor',
  'night',
  'suppressed-break',
  'suppressed-rest',
  'on-call',
  'standby',
  'termination-discount'
] as const

const isPayrollEvent = (event: string): event is TPayrollEvent =>
  (PAYROLL_EVENTS as readonly string[]).includes(event)

const PERCENTAGE_EVENTS = new Set<TPayrollEvent>(['payable', 'night'])

export const isPercentageEvent = (event: TPayrollEvent): boolean =>
  PERCENTAGE_EVENTS.has(event)

export const PAYROLL_EVENT_UNITS: Record<TPayrollEvent, TPayrollEventUnit> = {
  payable: 'hours',
  'salary-absence': 'hours',
  'salary-absence-days': 'count',
  'lost-weekly-rests': 'count',
  'lost-holidays': 'count',
  'under-floor': 'hours',
  night: 'hours',
  'suppressed-break': 'hours',
  'suppressed-rest': 'hours',
  'on-call': 'hours',
  standby: 'hours',
  'termination-discount': 'hours'
}

export const MAX_PAYROLL_EVENT_CODE_LENGTH = 20

export const CODE_FIELD_PREFIX = 'code-'

// The name of the event's field in the form and of its key in the activity log
export const getPayrollCodeFieldName = ({
  event,
  percentage
}: TPayrollEventReference): string =>
  `${CODE_FIELD_PREFIX}${event}${percentage === null ? '' : `-${percentage}`}`

export const parsePayrollCodeFieldName = (
  name: string
): TPayrollEventReference | null => {
  if (!name.startsWith(CODE_FIELD_PREFIX)) return null
  const rest = name.slice(CODE_FIELD_PREFIX.length)
  for (const event of PAYROLL_EVENTS) {
    if (!isPercentageEvent(event)) {
      if (rest === event) return { event, percentage: null }
      continue
    }
    const match = new RegExp(String.raw`^${event}-(\d+)$`).exec(rest)
    if (match) return { event, percentage: Number(match[1]) }
  }
  return null
}

export const isSameEvent = (
  a: TPayrollEventReference,
  b: TPayrollEventReference
): boolean => a.event === b.event && a.percentage === b.percentage

const compareEvents = (
  a: TPayrollEventReference,
  b: TPayrollEventReference
): number =>
  PAYROLL_EVENTS.indexOf(a.event) - PAYROLL_EVENTS.indexOf(b.event) ||
  (a.percentage ?? 0) - (b.percentage ?? 0)

// Every event without a percentage, plus one per percentage the company may pay, so a code is set before the
// percentage first shows in a report
export const listPayrollEvents = ({
  payablePercentages,
  nightPercentages,
  codes
}: {
  payablePercentages: number[]
  nightPercentages: number[]
  codes: Pick<PayrollEventCode, 'event' | 'percentage'>[]
}): TPayrollEventReference[] => {
  const references: TPayrollEventReference[] = [
    ...PAYROLL_EVENTS.filter((event) => !isPercentageEvent(event)).map(
      (event) => ({ event, percentage: null })
    ),
    ...payablePercentages.map((percentage) => ({
      event: 'payable' as const,
      percentage
    })),
    ...nightPercentages.map((percentage) => ({
      event: 'night' as const,
      percentage
    })),
    ...codes
      .filter(({ event }) => isPayrollEvent(event))
      .map(({ event, percentage }) => ({
        event: event as TPayrollEvent,
        percentage
      }))
  ]
  return references
    .filter(
      (reference, index) =>
        references.findIndex((other) => isSameEvent(other, reference)) === index
    )
    .toSorted(compareEvents)
}

export const getEventValue = (
  values: TAccountingValues,
  { event, percentage }: TPayrollEventReference
): number => {
  switch (event) {
    case 'payable': {
      return getPercentageMinutes(values.payable, Number(percentage))
    }
    case 'night': {
      return getPercentageMinutes(values.night, Number(percentage))
    }
    case 'salary-absence': {
      return values.salaryAbsence
    }
    case 'salary-absence-days': {
      return values.salaryAbsenceDays
    }
    case 'lost-weekly-rests': {
      return values.lostWeeklyRests
    }
    case 'lost-holidays': {
      return values.lostHolidays.length
    }
    case 'under-floor': {
      return values.underFloor
    }
    case 'suppressed-break': {
      return values.suppressedBreak
    }
    case 'suppressed-rest': {
      return values.suppressedRest
    }
    case 'on-call': {
      return values.onCall
    }
    case 'standby': {
      return values.standby
    }
    case 'termination-discount': {
      return values.terminationDiscount
    }
  }
}

// The payroll systems take the hours in decimal (2h30 is 2.5), rounded to the hundredth
export const toQuantity = (unit: TPayrollEventUnit, value: number): number =>
  unit === 'hours' ? Math.round((value / 60) * 100) / 100 : value

const getReportEvents = (rows: TAccountingRow[]): TPayrollEventReference[] =>
  listPayrollEvents({
    payablePercentages: rows.flatMap(({ payable }) =>
      payable.map(({ percentage }) => percentage)
    ),
    nightPercentages: rows.flatMap(({ night }) =>
      night.map(({ percentage }) => percentage)
    ),
    codes: []
  })

const hasValue = (
  row: TAccountingRow,
  reference: TPayrollEventReference
): boolean => getEventValue(row, reference) > 0

type TSavedCode = Pick<PayrollEventCode, 'event' | 'percentage'> & {
  code: string | null
}

export const findCode = (
  codes: TSavedCode[],
  reference: TPayrollEventReference
): string | null =>
  codes.find(
    ({ event, percentage }) =>
      event === reference.event && percentage === reference.percentage
  )?.code ?? null

// The payroll matches the employee by the payroll number and the event by its code, so a value without either
// would never reach the payroll
export const findExportIssues = (
  rows: TAccountingRow[],
  codes: TSavedCode[]
): TPayrollExportIssues => {
  const events = getReportEvents(rows)
  const rowsWithValues = rows.filter((row) =>
    events.some((reference) => hasValue(row, reference))
  )
  return {
    usersWithoutPayrollNumber: [
      ...new Set(
        rowsWithValues
          .filter(({ payrollNumber }) => !payrollNumber?.trim())
          .map(({ name }) => name)
      )
    ],
    eventsWithoutCode: events.filter(
      (reference) =>
        !findCode(codes, reference) &&
        rows.some((row) => hasValue(row, reference))
    )
  }
}

export const hasExportIssues = ({
  usersWithoutPayrollNumber,
  eventsWithoutCode
}: TPayrollExportIssues): boolean =>
  usersWithoutPayrollNumber.length > 0 || eventsWithoutCode.length > 0

export const buildEntries = (
  rows: TAccountingRow[],
  codes: TSavedCode[]
): TPayrollEntry[] => {
  const events = getReportEvents(rows)
  const entries: TPayrollEntry[] = []
  for (const row of rows) {
    if (!row.payrollNumber) continue
    for (const reference of events) {
      const code = findCode(codes, reference)
      const value = getEventValue(row, reference)
      if (code === null || value <= 0) continue
      const unit = PAYROLL_EVENT_UNITS[reference.event]
      entries.push({
        payrollNumber: row.payrollNumber,
        name: row.name,
        ...reference,
        code,
        unit,
        quantity: toQuantity(unit, value)
      })
    }
  }
  return entries
}
