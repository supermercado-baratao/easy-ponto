import { CNPJ_LENGTH } from '@/constants/length'
import type { PunchRecord } from '@/infra/database/types'
import { getDayMarks } from '@/models/journey/utils'
import { isIncluded } from '@/models/punch-record/utils'

import type {
  TAejProgram,
  TAejRep,
  TTimeSheet,
  TTimeSheetEmployee
} from '../types'
import {
  formatAejDatetime,
  formatHhmm,
  getContractualSchedules,
  getDayScheduleCode,
  getUsualScheduleCode
} from '../utils'

// Anexo VI of Portaria 671: the layout version, the type of the REPs and the literal of the signature line
const AEJ_VERSION = '002'
const REP_C_TYPE = '1'
const SIGNATURE_LINE = 'ASSINATURA_DIGITAL_EM_ARQUIVO_P7S'.padEnd(100, ' ')
const LINE_BREAK = '\r\n'

const MAX_TEXT_LENGTH = 150

const DSR = '1'
const UNJUSTIFIED_ABSENCE = '2'
const BANK_MOVEMENT = '3'
const BANK_CREDIT = '1'
const BANK_DEBIT = '2'

const LATIN_1_LIMIT = 255

// The file is ISO 8859-1 and the pipe separates the fields, so a free text loses what would break it
export const sanitizeText = (
  text: string,
  maxLength = MAX_TEXT_LENGTH
): string =>
  [...text.replaceAll(/\s*[|\r\n]+\s*/g, ' ').trim()]
    .map((character) => {
      if (character.codePointAt(0)! <= LATIN_1_LIMIT) return character
      const base = character.normalize('NFD').replaceAll(/\p{M}/gu, '')
      return [...base].every((part) => part.codePointAt(0)! <= LATIN_1_LIMIT)
        ? base
        : '?'
    })
    .join('')
    .slice(0, maxLength)

const toLine = (fields: (string | number)[]): string => fields.join('|')

const getDocumentType = (document: string): string =>
  document.length === CNPJ_LENGTH ? '1' : '2'

type TMark = {
  datetime: Date
  // A pre-assigned mark and the one of a day worked by the schedule have no record
  record: PunchRecord | null
  bySchedule: boolean
  type: 'E' | 'S' | 'D'
  sequence: number
}

// Each active punch alternates entry and exit by its pair, and a disregarded one takes the pair it falls in
const toMarks = (day: TTimeSheetEmployee['days'][number]): TMark[] => {
  const activeMarks = getDayMarks(day)
  const marks: TMark[] = activeMarks.map((mark, index) => ({
    ...mark,
    type: index % 2 === 0 ? 'E' : 'S',
    sequence: Math.floor(index / 2) + 1
  }))
  for (const record of day.disregardedRecords) {
    const activeBefore = activeMarks.filter(
      ({ datetime }) => datetime < record.datetime
    ).length
    marks.push({
      datetime: record.datetime,
      record,
      bySchedule: false,
      type: 'D',
      sequence: Math.floor(activeBefore / 2) + 1
    })
  }
  return marks.toSorted((a, b) => a.datetime.getTime() - b.datetime.getTime())
}

const getMarkSource = ({
  record,
  bySchedule
}: TMark): 'O' | 'I' | 'P' | 'X' => {
  if (!record) return bySchedule ? 'X' : 'P'
  return isIncluded(record) ? 'I' : 'O'
}

const getMarkReason = ({ record, type }: TMark): string => {
  if (!record) return ''
  if (type === 'D') return sanitizeText(record.disregardReason ?? '')
  return isIncluded(record) ? sanitizeText(record.reason ?? '') : ''
}

const toMarkLines = (
  employee: TTimeSheetEmployee,
  employeeId: number,
  repIds: Map<string, number>
): string[] => {
  const usualCode = getUsualScheduleCode(employee.days)
  return employee.days.flatMap((day) =>
    toMarks(day).map((mark) => {
      const source = getMarkSource(mark)
      const isFirstEntry = mark.type === 'E' && mark.sequence === 1
      return toLine([
        '05',
        employeeId,
        formatAejDatetime(mark.datetime),
        source === 'O' ? (repIds.get(mark.record!.deviceId!) ?? '') : '',
        mark.type,
        String(mark.sequence).padStart(3, '0'),
        source,
        isFirstEntry ? (getDayScheduleCode(day) ?? usualCode ?? '') : '',
        getMarkReason(mark)
      ])
    })
  )
}

const toAbsenceLines = (
  employee: TTimeSheetEmployee,
  employeeId: number
): string[] => {
  const entries: { date: string; fields: (string | number)[] }[] = []
  for (const { date, journey } of employee.days) {
    if (journey.kind === 'day-off')
      entries.push({ date, fields: [DSR, '', ''] })
    if (journey.absence > 0) {
      entries.push({ date, fields: [UNJUSTIFIED_ABSENCE, '', ''] })
    }
  }
  for (const { date, credit, debit } of employee.bankMovements) {
    if (credit > 0) {
      entries.push({ date, fields: [BANK_MOVEMENT, credit, BANK_CREDIT] })
    }
    if (debit > 0) {
      entries.push({ date, fields: [BANK_MOVEMENT, debit, BANK_DEBIT] })
    }
  }
  return entries
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(({ date, fields }) => {
      const [type, ...amounts] = fields
      return toLine(['07', employeeId, type, date, ...amounts])
    })
}

// Portaria 671, Anexo VI. The employees come with a CPF and each REP of the punches of the device with its
// serial number: the model checks both before building the file
export const buildAej = ({
  sheet: { company, period, nightWork, employees },
  reps,
  program,
  generatedAt
}: {
  sheet: Pick<TTimeSheet, 'company' | 'period' | 'nightWork' | 'employees'>
  reps: TAejRep[]
  program: TAejProgram
  generatedAt: Date
}): string => {
  const repIds = new Map(
    reps.map(({ deviceId }, index) => [deviceId, index + 1])
  )
  const header = [
    toLine([
      '01',
      company.documentType === 'cnpj' ? '1' : '2',
      company.document,
      '',
      '',
      sanitizeText(company.name),
      period.initialDate,
      period.finalDate,
      formatAejDatetime(generatedAt),
      AEJ_VERSION
    ])
  ]
  const repLines = reps.map(({ serialNumber }, index) =>
    toLine(['02', index + 1, REP_C_TYPE, serialNumber])
  )
  const links = employees.map(({ user }, index) =>
    toLine(['03', index + 1, user.cpf ?? '', sanitizeText(user.name)])
  )
  const schedules = getContractualSchedules(
    employees.flatMap(({ days }) => days),
    nightWork
  ).map(({ code, pairs, minutes }) =>
    toLine([
      '04',
      code,
      minutes,
      ...pairs.flatMap(({ entry, exit }) => [
        formatHhmm(entry),
        formatHhmm(exit)
      ])
    ])
  )
  const marks = employees.flatMap((employee, index) =>
    toMarkLines(employee, index + 1, repIds)
  )
  const absences = employees.flatMap((employee, index) =>
    toAbsenceLines(employee, index + 1)
  )
  const programLines = [
    toLine([
      '08',
      sanitizeText(program.name),
      program.version.slice(0, 8),
      getDocumentType(program.developerDocument),
      program.developerDocument,
      sanitizeText(program.developerName),
      program.developerEmail
    ])
  ]
  const trailer = toLine([
    '99',
    header.length,
    repLines.length,
    links.length,
    schedules.length,
    marks.length,
    0,
    absences.length,
    programLines.length
  ])
  return [
    ...header,
    ...repLines,
    ...links,
    ...schedules,
    ...marks,
    ...absences,
    ...programLines,
    trailer,
    SIGNATURE_LINE
  ]
    .map((line) => `${line}${LINE_BREAK}`)
    .join('')
}
