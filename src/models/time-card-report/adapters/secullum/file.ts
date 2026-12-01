import { isCNPJ, isCPF } from 'validation-br'
import * as xlsx from 'xlsx'

import { TIME_PAIRS, type TWeekdayKey } from '@/constants/time'
import { dayjs } from '@/infra/dayjs'
import { normalizeCnpj, normalizeCpf } from '@/infra/normalize'
import {
  InvalidExcelFileError,
  ReportSchedulePairsError
} from '@/models/time-card-report/errors'
import type {
  TReportCompany,
  TReportDisregardedRecord,
  TReportPeriod,
  TReportPunchRecord,
  TReportSchedule,
  TReportUser,
  TTimeCardReport
} from '@/models/time-card-report/types'
import { getWeekdayTimeFieldName } from '@/models/time-card-report/utils'

import {
  extractDayJustifications,
  mergeConsecutiveDays,
  type TDayJustification,
  type TPairCells
} from './justification'

export type TCell = string | null

export type TRow = TCell[]

type TPairColumns = { entry: number; exit: number }[]

type TEmployeeBlock = {
  headerRows: TRow[]
  dayHeader: TRow
  dayRows: TRow[]
  occurrenceHeader: TRow | null
  occurrenceRows: TRow[]
}

type TOccurrence = {
  datetime: Date
  kind: 'I' | 'D'
  reason: string | null
}

const PERIOD_PATTERN =
  /^De: (\d{2})\/(\d{2})\/(\d{4}) até (\d{2})\/(\d{2})\/(\d{4})/

const DAY_ROW_PATTERN = /^(\d{2})\/(\d{2})\/(\d{2}) - (\S+)$/

const DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(\*?)$/

const PAIR_LABEL_PATTERN = /^(ent|sai|saí)\.?\s*(\d+)$/i

const HOLIDAY_DAY_LABEL = 'feri'

const HOLIDAY_CODE = 'Feriado'

const SCHEDULE_TITLE = 'Horário de Trabalho'

const SCHEDULE_WEEKDAYS: Record<string, TWeekdayKey> = {
  SEG: 'monday',
  TER: 'tuesday',
  QUA: 'wednesday',
  QUI: 'thursday',
  SEX: 'friday',
  SÁB: 'saturday',
  DOM: 'sunday'
}

const FIELD_LABELS = {
  company: 'Empresa',
  cnpj: 'CNPJ',
  companyRegistration: 'Inscrição',
  name: 'Nome',
  registration: 'Matrícula',
  payrollNumber: 'Nº Folha',
  cpf: 'CPF',
  admissionDate: 'Admissão',
  position: 'Função',
  department: 'Departamento'
} as const

// The labels the report prints next to the fields, so an empty field never takes the next label as its value
const KNOWN_LABELS = new Set<string>([
  ...Object.values(FIELD_LABELS),
  'CTPS',
  'PIS',
  'Horário'
])

const MINUTES_PER_DAY = 24 * 60

const toText = (cell: unknown): string =>
  cell === null || cell === undefined ? '' : String(cell).trim()

// Secullum prints the labels with or without a colon, depending on the version
const toLabel = (cell: TCell): string => toText(cell).replace(/:$/, '')

export const readRows = async (file: File): Promise<TRow[]> => {
  const buffer = Buffer.from(await file.arrayBuffer())
  const workbook = xlsx.read(buffer, { type: 'buffer' })
  return xlsx.utils
    .sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], {
      header: 1,
      raw: false,
      defval: null,
      blankrows: true
    })
    .map((row) => row.map((cell) => toText(cell) || null))
}

const toIsoDate = (date: string): string | null => {
  const [, day, month, year] = DATE_PATTERN.exec(date) ?? []
  if (!day) return null
  const fullYear = year.length === 2 ? Number(year) + 2000 : Number(year)
  return `${fullYear}-${month}-${day}`
}

const toMinutes = (time: string): number | null => {
  const [, hours, minutes] = TIME_PATTERN.exec(time) ?? []
  return hours ? Number(hours) * 60 + Number(minutes) : null
}

const toDatetime = (date: string, minutes: number): Date =>
  dayjs(date).startOf('day').add(minutes, 'minute').toDate()

const isTime = (cell: TCell): boolean => TIME_PATTERN.test(toText(cell))

export const extractPeriod = (rows: TRow[]): TReportPeriod => {
  for (const row of rows) {
    const [, startDay, startMonth, startYear, endDay, endMonth, endYear] =
      PERIOD_PATTERN.exec(toText(row[0])) ?? []
    if (startDay) {
      return {
        startDate: `${startYear}-${startMonth}-${startDay}`,
        endDate: `${endYear}-${endMonth}-${endDay}`
      }
    }
  }
  throw new InvalidExcelFileError(new Error('The period was not found'))
}

const isDayHeader = (row: TRow): boolean =>
  toLabel(row[0]) === 'Data' &&
  row.some((cell) => PAIR_LABEL_PATTERN.test(toText(cell)))

const isOccurrenceHeader = (row: TRow): boolean => {
  const labels = new Set(row.map((cell) => toLabel(cell).toUpperCase()))
  return labels.has('DATA') && labels.has('HORA') && labels.has('OCORRÊNCIA')
}

const findColumn = (row: TRow, label: string): number =>
  row.findIndex((cell) => toLabel(cell).toUpperCase() === label)

const isOccurrenceRow = (header: TRow, row: TRow): boolean =>
  ['I', 'D'].includes(toText(row[findColumn(header, 'OCORRÊNCIA')]))

const splitBlocks = (rows: TRow[]): TEmployeeBlock[] => {
  const blocks: TEmployeeBlock[] = []
  let headerRows: TRow[] = []
  for (const row of rows) {
    const block = blocks.at(-1)
    if (isDayHeader(row)) {
      blocks.push({
        headerRows,
        dayHeader: row,
        dayRows: [],
        occurrenceHeader: null,
        occurrenceRows: []
      })
      headerRows = []
      continue
    }
    if (block && DAY_ROW_PATTERN.test(toText(row[0]))) {
      block.dayRows.push(row)
      continue
    }
    if (block && isOccurrenceHeader(row)) {
      block.occurrenceHeader = row
      continue
    }
    if (
      block?.occurrenceHeader &&
      isOccurrenceRow(block.occurrenceHeader, row)
    ) {
      block.occurrenceRows.push(row)
      continue
    }
    headerRows.push(row)
  }
  return blocks
}

// The fields sit on the left of the "Horário de Trabalho" block, which shares their rows
const getFieldsLimit = (rows: TRow[]): number => {
  for (const row of rows) {
    const column = row.findIndex((cell) => toLabel(cell) === SCHEDULE_TITLE)
    if (column !== -1) return column
  }
  return Infinity
}

// Undefined when the report doesn't print the field, null when it prints the field empty
const findField = (rows: TRow[], label: string): string | null | undefined => {
  const limit = getFieldsLimit(rows)
  for (const row of rows) {
    const end = Math.min(row.length, limit)
    for (let column = 0; column < end; column++) {
      if (toLabel(row[column]) !== label) continue
      for (let next = column + 1; next < end; next++) {
        const value = toText(row[next])
        if (!value) continue
        return KNOWN_LABELS.has(toLabel(row[next])) ? null : value
      }
      return null
    }
  }
  return undefined
}

const extractCompany = (rows: TRow[]): TReportCompany => {
  const cnpj = normalizeCnpj(findField(rows, FIELD_LABELS.cnpj) ?? '')
  return {
    name: findField(rows, FIELD_LABELS.company) ?? '',
    cpfCnpj: isCNPJ(cnpj) ? cnpj : '',
    registration: findField(rows, FIELD_LABELS.companyRegistration) ?? null
  }
}

const mapField = <T>(
  value: string | null | undefined,
  map: (value: string) => T | null
): T | null | undefined => (value ? map(value) : (value as null | undefined))

const extractUser = (rows: TRow[]): TReportUser => {
  const name = findField(rows, FIELD_LABELS.name)
  if (!name) {
    throw new InvalidExcelFileError(new Error('An employee has no name'))
  }
  const user: TReportUser = {
    name,
    // The registration of an employee comes from the device, so an empty one keeps it
    registration: findField(rows, FIELD_LABELS.registration) ?? undefined,
    payrollNumber: findField(rows, FIELD_LABELS.payrollNumber),
    position: findField(rows, FIELD_LABELS.position),
    department: findField(rows, FIELD_LABELS.department),
    cpf: mapField(findField(rows, FIELD_LABELS.cpf), (value) => {
      const cpf = normalizeCpf(value)
      return isCPF(cpf) ? cpf : null
    }),
    admissionDate: mapField(
      findField(rows, FIELD_LABELS.admissionDate),
      (value) => {
        const date = toIsoDate(value)
        return date ? dayjs(date).toDate() : null
      }
    )
  }
  return Object.fromEntries(
    Object.entries(user).filter(([, value]) => value !== undefined)
  ) as TReportUser
}

const toPairColumns = (row: TRow): TPairColumns => {
  const pairs = new Map<number, { entry?: number; exit?: number }>()
  for (const [column, cell] of row.entries()) {
    const [, kind, number] = PAIR_LABEL_PATTERN.exec(toText(cell)) ?? []
    if (!kind) continue
    const pair = pairs.get(Number(number)) ?? {}
    pair[kind.toLowerCase() === 'ent' ? 'entry' : 'exit'] = column
    pairs.set(Number(number), pair)
  }
  return [...pairs]
    .toSorted(([first], [second]) => first - second)
    .map(([, { entry = -1, exit = -1 }]) => ({ entry, exit }))
}

const toScheduleTime = (cell: TCell): string => {
  const minutes = toMinutes(toText(cell))
  return minutes === null || toText(cell).includes('*')
    ? ''
    : toText(cell).padStart(5, '0')
}

const extractSchedule = (
  rows: TRow[],
  employeeName: string,
  startDate: string
): TReportSchedule | null => {
  const labelRow = rows.find((row) =>
    row.some((cell) => /^ent\.?\s*1$/i.test(toText(cell)))
  )
  if (!labelRow) return null
  const pairs = toPairColumns(labelRow)
  const weekdayColumn = pairs[0].entry - 1
  const schedule: TReportSchedule = { userName: employeeName, startDate }
  let hasTimes = false
  for (const row of rows) {
    const weekday = SCHEDULE_WEEKDAYS[toText(row[weekdayColumn]).toUpperCase()]
    if (!weekday) continue
    for (const [index, { entry, exit }] of pairs.entries()) {
      const startTime = toScheduleTime(row[entry])
      const endTime = toScheduleTime(row[exit])
      if (index >= TIME_PAIRS.length) {
        if (startTime || endTime)
          throw new ReportSchedulePairsError(employeeName)
        continue
      }
      const fields = TIME_PAIRS[index]
      schedule[getWeekdayTimeFieldName(weekday, fields.entry)] = startTime
      schedule[getWeekdayTimeFieldName(weekday, fields.exit)] = endTime
      hasTimes ||= !!(startTime || endTime)
    }
  }
  return hasTimes ? schedule : null
}

// The report prints a journey that crosses midnight in the row of the day it starts, so a time is on the
// next day when it lands closer to the previous one there. A time typed before the previous one by mistake
// stays on the day
export const toPunchMinutes = (times: string[]): number[] => {
  const result: number[] = []
  let offset = 0
  for (const time of times) {
    const minutes = toMinutes(time)! + offset
    const previous = result.at(-1)
    if (
      previous !== undefined &&
      minutes < previous &&
      minutes + MINUTES_PER_DAY - previous < previous - minutes
    ) {
      offset += MINUTES_PER_DAY
      result.push(minutes + MINUTES_PER_DAY)
      continue
    }
    result.push(minutes)
  }
  return result
}

const extractOccurrences = (block: TEmployeeBlock): TOccurrence[] => {
  const header = block.occurrenceHeader
  if (!header) return []
  const columns = {
    date: findColumn(header, 'DATA'),
    time: findColumn(header, 'HORA'),
    kind: findColumn(header, 'OCORRÊNCIA'),
    reason: findColumn(header, 'MOTIVO')
  }
  const occurrences: TOccurrence[] = []
  let date: string | null = null
  for (const row of block.occurrenceRows) {
    date = toIsoDate(toText(row[columns.date])) ?? date
    const minutes = toMinutes(toText(row[columns.time]))
    if (!date || minutes === null) continue
    occurrences.push({
      datetime: toDatetime(date, minutes),
      kind: toText(row[columns.kind]) as TOccurrence['kind'],
      reason: columns.reason === -1 ? null : toText(row[columns.reason]) || null
    })
  }
  return occurrences
}

const getDatetimeKey = (datetime: Date): string =>
  dayjs(datetime).format('YYYY-MM-DD HH:mm')

// A punch after midnight may be listed on the day its journey started
const findIncludedReason = (
  reasons: Map<string, string | null>,
  datetime: Date
): string | null =>
  reasons.get(getDatetimeKey(datetime)) ??
  reasons.get(getDatetimeKey(dayjs(datetime).subtract(1, 'day').toDate())) ??
  null

type TBlockData = {
  punchRecords: TReportPunchRecord[]
  disregardedRecords: TReportDisregardedRecord[]
  dayJustifications: TDayJustification[]
  holidays: string[]
}

const extractDays = (
  block: TEmployeeBlock,
  employeeName: string,
  schedule: TReportSchedule | null
): TBlockData => {
  const pairs = toPairColumns(block.dayHeader)
  const occurrences = extractOccurrences(block)
  const includedReasons = new Map(
    occurrences
      .filter(({ kind }) => kind === 'I')
      .map(({ datetime, reason }) => [getDatetimeKey(datetime), reason])
  )
  const data: TBlockData = {
    punchRecords: [],
    disregardedRecords: occurrences
      .filter(({ kind }) => kind === 'D')
      .map(({ datetime, reason }) => ({
        userName: employeeName,
        datetime,
        reason
      })),
    dayJustifications: [],
    holidays: []
  }

  for (const row of block.dayRows) {
    const [, day, month, year, label] = DAY_ROW_PATTERN.exec(toText(row[0]))!
    const date = `${Number(year) + 2000}-${month}-${day}`
    const cells: TPairCells[] = pairs.map(({ entry, exit }) => ({
      entry: entry === -1 ? null : row[entry],
      exit: exit === -1 ? null : row[exit]
    }))
    const values = cells.flatMap(({ entry, exit }) => [entry, exit])
    if (
      label === HOLIDAY_DAY_LABEL ||
      values.some((cell) => toText(cell) === HOLIDAY_CODE)
    ) {
      data.holidays.push(date)
    }

    const times = values
      .filter((cell) => isTime(cell))
      .map((cell) => toText(cell))
    for (const [index, minutes] of toPunchMinutes(times).entries()) {
      const datetime = toDatetime(date, minutes)
      // Times marked with `*` were included in the source system, so they are not in the AFD
      const included = times[index].endsWith('*')
      data.punchRecords.push({
        userName: employeeName,
        datetime,
        afdDatetime: included ? null : datetime,
        reason: included ? findIncludedReason(includedReasons, datetime) : null
      })
    }

    data.dayJustifications.push(
      ...extractDayJustifications({
        userName: employeeName,
        date,
        cells,
        schedule
      })
    )
  }
  return data
}

export const extractReport = (rows: TRow[]): TTimeCardReport => {
  const period = extractPeriod(rows)
  const blocks = splitBlocks(rows)
  if (blocks.length === 0) {
    throw new InvalidExcelFileError(new Error('No employee was found'))
  }
  const report: TTimeCardReport = {
    period,
    company: extractCompany(blocks[0].headerRows),
    users: [],
    punchRecords: [],
    disregardedRecords: [],
    schedules: [],
    justifications: [],
    holidays: []
  }
  const dayJustifications: TDayJustification[] = []
  const holidays = new Set<string>()

  for (const block of blocks) {
    const user = extractUser(block.headerRows)
    report.users.push(user)
    const schedule = extractSchedule(
      block.headerRows,
      user.name,
      period.startDate
    )
    if (schedule) report.schedules.push(schedule)
    const data = extractDays(block, user.name, schedule)
    report.punchRecords.push(...data.punchRecords)
    report.disregardedRecords.push(...data.disregardedRecords)
    dayJustifications.push(...data.dayJustifications)
    for (const date of data.holidays) holidays.add(date)
  }

  report.justifications = mergeConsecutiveDays(dayJustifications)
  report.holidays = holidays
    .values()
    .toArray()
    .toSorted((first, second) => first.localeCompare(second))
  return report
}
