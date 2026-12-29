import { randomUUID } from 'node:crypto'

import type {
  RecordDiscard,
  TUserInputData,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { TPunchRecordCreateManyExistentsInAfdData } from '@/models/punch-record/types'
import { getPlaceholderName, isInactiveUser } from '@/models/user/utils'

import { DeviceUserWithoutCpfError, UnknownAfdPunchError } from '../errors'
import type { TParsedAfdEmployeeRecord, TParsedAfdRecord } from '../types'
import {
  CPF_EMPLOYEE_RECORD_LENGTH,
  EMPLOYEE_RECORD_TYPE,
  PIS_EMPLOYEE_RECORD_LENGTH,
  PUNCH_RECORD_TYPES
} from './afd-file'
import { getRecordDate } from './nsr'

type TDocuments = Pick<User, 'pis' | 'cpf'>

const toDatetime = ({ date, time }: TParsedAfdRecord): Date =>
  dayjs(`${date} ${time}:00`).toDate()

// A readmitted or corrected employee may have only one of the documents, so each one is looked up apart
const findByDocuments = <T extends TDocuments>(
  items: T[]
): ((documents: TDocuments) => T | undefined) => {
  const byPis = new Map(items.map((item) => [item.pis, item]))
  const byCpf = new Map(items.map((item) => [item.cpf, item]))
  return ({ pis, cpf }) =>
    (pis === null ? undefined : byPis.get(pis)) ??
    (cpf === null ? undefined : byCpf.get(cpf))
}

export const mapParsedAfdToPunchRecordCreateMany = (
  parsedAfd: TParsedAfdRecord[],
  {
    companyId,
    deviceId,
    users
  }: {
    companyId: string
    deviceId: string
    users: Pick<User, 'id' | 'pis' | 'cpf'>[]
  }
): TPunchRecordCreateManyExistentsInAfdData => {
  const findUser = findByDocuments(users)
  return parsedAfd.map((record) => {
    const user = findUser(record)
    if (!user) throw new Error(`NSR ${record.nsr} belongs to no employee`)
    return {
      companyId,
      deviceId,
      userId: user.id,
      datetime: toDatetime(record),
      afdDatetime: toDatetime(record),
      nsr: record.nsr,
      registrationType: record.registrationType,
      hexadecimalCheckDigit: record.hexadecimalCheckDigit
    }
  })
}

// The device answers a date with the day before it too, and the company reads nothing before its start (#196)
export const filterBeforeDate = <T extends Pick<TParsedAfdRecord, 'date'>>(
  records: T[],
  startDate: string | null
): T[] =>
  startDate ? records.filter(({ date }) => date >= startDate) : records

export const filterAfterDate = <T extends Pick<TParsedAfdRecord, 'date'>>(
  records: T[],
  endDate: string | null
): T[] => (endDate ? records.filter(({ date }) => date <= endDate) : records)

// The AFD of the device keeps the punches of a discarded employee, so they would come back as a former
// employee. A punch after the discard belongs to a readmission with the same document, so it is saved (#170)
export const filterDiscardedRecords = <
  T extends Pick<TParsedAfdRecord, 'pis' | 'cpf' | 'nsr'>
>(
  records: T[],
  discards: Pick<RecordDiscard, 'pis' | 'cpf' | 'untilNsr'>[]
): T[] => {
  const findDiscard = findByDocuments(
    discards.filter(({ untilNsr }) => untilNsr !== null)
  )
  return records.filter((record) => {
    const discard = findDiscard(record)
    return !discard || record.nsr > discard.untilNsr!
  })
}

const removeCarriageReturn = (line: string): string =>
  line.endsWith('\r') ? line.slice(0, -1) : line

const DAY = String.raw`(?:0[1-9]|[12]\d|3[01])`
const MONTH = '(?:0[1-9]|1[0-2])'
const HOUR = String.raw`(?:[01]\d|2[0-3])`
const MINUTE = String.raw`[0-5]\d`

const PIS_PUNCH = new RegExp(
  String.raw`^\d{9}3${DAY}${MONTH}\d{4}${HOUR}${MINUTE}\d{12}.{4}$`
)

// The field of the CPF has 12 digits, and the CPF takes the last 11
const CPF_PUNCH = new RegExp(
  String.raw`^\d{9}3\d{4}-${MONTH}-${DAY}T${HOUR}:${MINUTE}:\d{2}[+-]\d{4}0\d{11}.{4}$`
)

const parsePunch = (line: string): TParsedAfdRecord | null => {
  const record = {
    nsr: Number(line.slice(0, 9)),
    registrationType: line.slice(9, 10),
    date: getRecordDate(line),
    hexadecimalCheckDigit: line.slice(-4)
  }
  if (PIS_PUNCH.test(line)) {
    return {
      ...record,
      time: `${line.slice(18, 20)}:${line.slice(20, 22)}`,
      pis: line.slice(22, 34),
      cpf: null
    }
  }
  // The time comes with its offset, and the wall clock is the one the employee saw
  if (CPF_PUNCH.test(line)) {
    return {
      ...record,
      time: line.slice(21, 26),
      pis: null,
      cpf: line.slice(35, 46)
    }
  }
  return null
}

const isPunchLine = (line: string): boolean =>
  /^(?!000000000|999999999)\d{9}/.test(line) &&
  PUNCH_RECORD_TYPES.includes(line[9])

const toLines = (afd: string): string[] =>
  afd.split('\n').map((line) => removeCarriageReturn(line))

// A punch left out would never be read again, since the marker moves over it, so one in a layout Easy Ponto
// doesn't know refuses the batch (#340)
export const parseAfd = (afd: string): TParsedAfdRecord[] =>
  toLines(afd)
    .filter((line) => isPunchLine(line))
    .map((line) => {
      const record = parsePunch(line)
      if (!record) throw new UnknownAfdPunchError(Number(line.slice(0, 9)))
      return record
    })

export const parseAfdEmployeeRecords = (
  afd: string
): TParsedAfdEmployeeRecord[] =>
  toLines(afd)
    .filter((line) => line[9] === EMPLOYEE_RECORD_TYPE)
    .flatMap((line) => {
      const nsr = Number(line.slice(0, 9))
      if (line.length === PIS_EMPLOYEE_RECORD_LENGTH) {
        return {
          nsr,
          operation: line.slice(22, 23),
          pis: line.slice(23, 35),
          cpf: null,
          name: line.slice(35, 87).trim()
        }
      }
      if (line.length === CPF_EMPLOYEE_RECORD_LENGTH) {
        return {
          nsr,
          operation: line.slice(34, 35),
          pis: null,
          // The field has 12 digits, and the CPF takes the last 11
          cpf: line.slice(36, 47),
          name: line.slice(47, 99).trim()
        }
      }
      return []
    })

const findLastName = (
  { pis, cpf }: TDocuments,
  employeeRecords: TParsedAfdEmployeeRecord[]
): string | undefined =>
  employeeRecords
    .filter((record) => record.pis === pis && record.cpf === cpf && record.name)
    .toSorted((a, b) => a.nsr - b.nsr)
    .at(-1)?.name

const normalizeName = (name: string): string =>
  name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .toLowerCase()

// Someone a device identifies by the CPF may be a saved employee whose CPF is missing, and saving them again
// would split their punches, so the editor fills in the CPF first (#340)
export const assertNoMissingCpf = (
  unmatched: { name: string; pis: string | null }[],
  users: Pick<User, 'name' | 'cpf' | 'status'>[]
): void => {
  const names = new Set(
    unmatched
      .filter(({ pis }) => pis === null)
      .map(({ name }) => normalizeName(name))
  )
  const missing = users.filter(
    (user) =>
      user.cpf === null &&
      !isInactiveUser(user) &&
      names.has(normalizeName(user.name))
  )
  if (missing.length > 0) {
    throw new DeviceUserWithoutCpfError(missing.map(({ name }) => name))
  }
}

// The device lists only the people registered on it, so a document of the AFD that no saved user has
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
  users: Pick<User, 'name' | 'pis' | 'cpf' | 'status'>[]
  companyId: string
}): (TUserInputData & Pick<User, 'id'>)[] => {
  const findUser = findByDocuments(users)
  const formerDocuments = new Map(
    records
      .filter((record) => !findUser(record))
      .map(({ pis, cpf }) => [`${pis}|${cpf}`, { pis, cpf }])
  )
  const formerUsers = formerDocuments
    .values()
    .map((documents) => ({
      ...documents,
      name:
        findLastName(documents, employeeRecords) ??
        getPlaceholderName(documents)
    }))
    .toArray()
  assertNoMissingCpf(formerUsers, users)
  return formerUsers.map((user) => ({
    ...user,
    id: randomUUID(),
    companyId,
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
