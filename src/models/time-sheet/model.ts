import { PROGRAM_NAME, PROGRAM_VERSION } from '@/constants/program'
import type { Device, User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { isCountedPartTime } from '@/models/contract-limit/utils'
import { getBankMovements } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { sumDays } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import {
  getNightWork,
  selectRegimeVersionInEffect
} from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { coversDate } from '@/models/justification/utils'
import { isIncluded, resolvePeriod } from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { SigningCertificateNotFoundError } from '@/models/signing-certificate/errors'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import { deviceRepository } from '@/repositories/device-repository'
import { hoursBankAdjustmentRepository } from '@/repositories/hours-bank-adjustment-repository'
import { hoursBankPaymentRepository } from '@/repositories/hours-bank-payment-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { userRepository } from '@/repositories/user-repository'

import { buildAej } from './_utils/aej'
import {
  AejMissingCpfError,
  AejMissingSerialNumberError,
  TimeSheetEmptyError
} from './errors'
import { findParamsSchema } from './schema'
import type {
  TAejFile,
  TAejRep,
  TTimeSheet,
  TTimeSheetEmployee,
  TTimeSheetFindParams
} from './types'
import { toTimeSheetCompany } from './utils'

const findUsers = async (
  companyId: string,
  userIds: string[] | undefined
): Promise<User[]> => {
  const users = await userRepository.findManyByCompanyId(companyId)
  if (!userIds) return users
  const missing = userIds.filter((userId) =>
    users.every(({ id }) => id !== userId)
  )
  if (missing.length > 0) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `Users ${missing.join(', ')} not found in company ${companyId}`
    })
  }
  return users.filter(({ id }) => userIds.includes(id))
}

// The company's time sheet lists whoever punched or had a workday in the period, so the employees who left
// before it, or haven't started yet, stay out
const isInTimeSheet = ({ days }: TTimeSheetEmployee): boolean =>
  days.some(
    ({ punchRecords, disregardedRecords, schedule }) =>
      punchRecords.length > 0 ||
      disregardedRecords.length > 0 ||
      schedule?.kind === 'work'
  )

const find = async (params: TTimeSheetFindParams): Promise<TTimeSheet> => {
  const {
    companyId,
    userId,
    userIds: chosenIds,
    initialDate,
    finalDate
  } = findParamsSchema.parse(params)
  const chosenUserIds = userId ? [userId] : chosenIds
  const period = resolvePeriod({ initialDate, finalDate })
  const [company, users, rules, regimeVersions] = await Promise.all([
    companyModel.findUniqueById(companyId),
    findUsers(companyId, chosenUserIds),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const userIds = users.map(({ id }) => id)
  const [companyDays, shiftDays, justifications, adjustments, payments] =
    await Promise.all([
      journeyModel.findCompanyDays({
        companyId,
        users,
        period,
        rules,
        regimeVersions
      }),
      shiftAssignmentModel.findCompanyDays({ companyId, ...period }),
      justificationRepository.findManyInPeriodByUserIds({
        userIds,
        ...period
      }),
      hoursBankAdjustmentRepository.findManyInPeriod({ userIds, ...period }),
      hoursBankPaymentRepository.findManyInPeriod({ userIds, ...period })
    ])

  const employees = users
    .map((user): TTimeSheetEmployee => {
      const userShiftDays =
        shiftDays.find((item) => item.userId === user.id)?.days ?? []
      const journeyDays =
        companyDays.find((item) => item.userId === user.id)?.days ?? []
      const userJustifications = justifications.filter(
        (justification) => justification.userId === user.id
      )
      return {
        user: {
          id: user.id,
          name: user.name,
          cpf: user.cpf,
          pis: user.pis,
          admissionDate: user.admissionDate,
          position: user.position,
          contractType: user.contractType,
          untrackedReason: user.untrackedReason
        },
        days: journeyDays.map((day) => ({
          ...day,
          schedule: userShiftDays.find(({ date }) => date === day.date) ?? null,
          justifications: userJustifications.filter((justification) =>
            coversDate(justification, day.date)
          )
        })),
        totals: sumDays(journeyDays),
        bankMovements: getBankMovements({
          days: journeyDays,
          adjustments: adjustments.filter(
            (adjustment) => adjustment.userId === user.id
          ),
          payments: payments.filter((payment) => payment.userId === user.id),
          regimeVersions,
          partTime: isCountedPartTime(user)
        })
      }
    })
    .filter((employee) => !!chosenUserIds || isInTimeSheet(employee))
    .toSorted((a, b) => a.user.name.localeCompare(b.user.name))
  if (employees.length === 0) throw new TimeSheetEmptyError()

  return {
    company: toTimeSheetCompany(company),
    period,
    issuedAt: wallClockNow().format('YYYY-MM-DDTHH:mm'),
    nightWork: getNightWork(
      selectRegimeVersionInEffect(regimeVersions, period.initialDate)
    ),
    employees
  }
}

// Anexo VI of Portaria 671, record 02: each REP of the punches of the device, in the order the company
// started using them, names its serial number (#208)
const findReps = ({ employees }: TTimeSheet, devices: Device[]): TAejRep[] => {
  const deviceIds = new Set(
    employees.flatMap(({ days }) =>
      days.flatMap(({ punchRecords, disregardedRecords }) =>
        [...punchRecords, ...disregardedRecords]
          .filter((record) => !isIncluded(record))
          .map(({ deviceId }) => deviceId)
      )
    )
  )
  const reps = devices.filter(({ id }) => deviceIds.has(id))
  if (
    reps.length < deviceIds.size ||
    reps.some(({ serialNumber }) => !serialNumber)
  ) {
    throw new AejMissingSerialNumberError()
  }
  return reps.map(({ id, serialNumber }) => ({
    deviceId: id,
    serialNumber: serialNumber!
  }))
}

const generateAej = async (
  params: Omit<TTimeSheetFindParams, 'userId'>
): Promise<TAejFile> => {
  const { companyId } = findParamsSchema.parse(params)
  const certificate = await signingCertificateModel.findSummary({ companyId })
  if (!certificate) throw new SigningCertificateNotFoundError()
  const [sheet, devices] = await Promise.all([
    find({ ...params, userId: undefined, userIds: undefined }),
    deviceRepository.findManyByCompanyId(companyId)
  ])
  const withoutCpf = sheet.employees.filter(({ user }) => !user.cpf)
  if (withoutCpf.length > 0) {
    throw new AejMissingCpfError(withoutCpf.map(({ user }) => user.name))
  }
  const reps = findReps(sheet, devices)

  const generatedAt = new Date()
  const content = Buffer.from(
    buildAej({
      sheet,
      reps,
      program: {
        name: PROGRAM_NAME,
        version: PROGRAM_VERSION,
        developerName: certificate.holderName,
        developerDocument: certificate.holderDocument,
        developerEmail: certificate.email
      },
      generatedAt: wallClockNow().toDate()
    }),
    'latin1'
  )
  const { signature } = await signingCertificateModel.sign({
    companyId,
    content,
    signedAt: generatedAt
  })
  const fileName = `AEJ_${sheet.company.document}_${dayjs(sheet.period.initialDate).format('YYYYMMDD')}_${dayjs(sheet.period.finalDate).format('YYYYMMDD')}.txt`
  return {
    fileName,
    content,
    signatureFileName: `${fileName}.p7s`,
    signature
  }
}

const hasSerialNumbers = async (companyId: string): Promise<boolean> => {
  const devices = await deviceRepository.findManyByCompanyId(companyId)
  // A device registered and never read has no punches to name (#346)
  return (
    devices.some(({ serialNumber }) => !!serialNumber) &&
    devices.every(
      ({ serialNumber, syncStartDate, lastNsr }) =>
        !!serialNumber || (syncStartDate !== null && lastNsr === null)
    )
  )
}

export const timeSheetModel = { find, generateAej, hasSerialNumbers }
