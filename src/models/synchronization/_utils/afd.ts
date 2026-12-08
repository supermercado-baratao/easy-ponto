import type {
  RecordDiscard,
  TUserInputData,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { TPunchRecordCreateManyExistentsInAfdData } from '@/models/punch-record/types'
import { getPlaceholderName } from '@/models/user/utils'

import type { TParsedAfdEmployeeRecord, TParsedAfdRecord } from '../types'
import {
  EMPLOYEE_RECORD_LENGTH,
  EMPLOYEE_RECORD_TYPE,
  PUNCH_RECORD_LENGTH
} from './afd-file'

const toDatetime = (date: string, time: string): Date => {
  const day = date.slice(0, 2)
  const month = date.slice(2, 4)
  const year = date.slice(4, 8)
  const hour = time.slice(0, 2)
  const minute = time.slice(2, 4)
  return dayjs(`${year}-${month}-${day} ${hour}:${minute}:00`).toDate()
}

export const mapParsedAfdToPunchRecordCreateMany = (
  parsedAfd: TParsedAfdRecord[],
  { companyId, deviceId }: { companyId: string; deviceId: string }
): TPunchRecordCreateManyExistentsInAfdData =>
  parsedAfd.map((record) => ({
    companyId,
    deviceId,
    pis: record.pis,
    datetime: toDatetime(record.date, record.time),
    afdDatetime: toDatetime(record.date, record.time),
    nsr: record.nsr,
    registrationType: record.registrationType,
    hexadecimalCheckDigit: record.hexadecimalCheckDigit
  }))

// The device answers a date with the day before it too, and the company reads nothing before its start (#196)
export const filterBeforeDate = <T extends Pick<TParsedAfdRecord, 'date'>>(
  records: T[],
  startDate: string | null
): T[] => {
  if (!startDate) return records
  const start = startDate.replaceAll('-', '')
  return records.filter(
    ({ date }) =>
      `${date.slice(4, 8)}${date.slice(2, 4)}${date.slice(0, 2)}` >= start
  )
}

export const filterAfterDate = <T extends Pick<TParsedAfdRecord, 'date'>>(
  records: T[],
  endDate: string | null
): T[] => {
  if (!endDate) return records
  const end = endDate.replaceAll('-', '')
  return records.filter(
    ({ date }) =>
      `${date.slice(4, 8)}${date.slice(2, 4)}${date.slice(0, 2)}` <= end
  )
}

// The AFD of the device keeps the punches of a discarded employee, so they would come back as a former
// employee. A punch after the discard belongs to a readmission with the same PIS, so it is saved (#170)
export const filterDiscardedRecords = <
  T extends Pick<TParsedAfdRecord, 'pis' | 'nsr'>
>(
  records: T[],
  discards: Pick<RecordDiscard, 'pis' | 'untilNsr'>[]
): T[] => {
  const untilNsrByPis = new Map<string, number>()
  for (const { pis, untilNsr } of discards) {
    if (untilNsr !== null) untilNsrByPis.set(pis, untilNsr)
  }
  return records.filter(
    ({ pis, nsr }) => !untilNsrByPis.has(pis) || nsr > untilNsrByPis.get(pis)!
  )
}

const removeCarriageReturn = (line: string): string =>
  line.endsWith('\r') ? line.slice(0, -1) : line

export const parseAfd = (afd: string): TParsedAfdRecord[] => {
  const lines = afd.split('\n').map((line) => removeCarriageReturn(line))
  const records: TParsedAfdRecord[] = lines
    .map((line) => {
      if (line.length !== PUNCH_RECORD_LENGTH) {
        return
      }
      return {
        nsr: Number(line.slice(0, 9)),
        registrationType: line.slice(9, 10),
        date: line.slice(10, 18),
        time: line.slice(18, 22),
        pis: line.slice(22, 34),
        hexadecimalCheckDigit: line.slice(34, 38)
      }
    })
    .filter((line) => line !== undefined)
  return records
}

export const parseAfdEmployeeRecords = (
  afd: string
): TParsedAfdEmployeeRecord[] =>
  afd
    .split('\n')
    .map((line) => removeCarriageReturn(line))
    .filter(
      (line) =>
        line.length === EMPLOYEE_RECORD_LENGTH &&
        line[9] === EMPLOYEE_RECORD_TYPE
    )
    .map((line) => ({
      nsr: Number(line.slice(0, 9)),
      operation: line.slice(22, 23),
      pis: line.slice(23, 35),
      name: line.slice(35, 87).trim()
    }))

const findLastName = (
  pis: string,
  employeeRecords: TParsedAfdEmployeeRecord[]
): string | undefined =>
  employeeRecords
    .filter((record) => record.pis === pis && record.name)
    .toSorted((a, b) => a.nsr - b.nsr)
    .at(-1)?.name

// The device lists only the people registered on it, so a PIS of the AFD that no saved user has
// belongs to someone removed before the first synchronization. Their punches are kept, since the
// employer must keep the time records of former employees (#30)
export const getFormerUsersToCreate = ({
  records,
  employeeRecords,
  users,
  companyId
}: {
  records: TParsedAfdRecord[]
  employeeRecords: TParsedAfdEmployeeRecord[]
  users: Pick<User, 'pis'>[]
  companyId: string
}): TUserInputData[] => {
  const savedPis = new Set(users.map(({ pis }) => pis))
  const formerPis = new Set(
    records.map(({ pis }) => pis).filter((pis) => !savedPis.has(pis))
  )
  return [...formerPis].map((pis) => ({
    companyId,
    pis,
    name: findLastName(pis, employeeRecords) ?? getPlaceholderName(pis),
    cpf: null,
    code: '',
    registration: '',
    rfid: '',
    bars: '',
    password: '',
    templatesCount: 0,
    authUserId: null,
    admissionDate: null,
    department: null,
    payrollNumber: null,
    position: null,
    status: 'dismissed'
  }))
}
