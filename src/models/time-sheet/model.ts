import { CNPJ_LENGTH, CPF_LENGTH } from '@/constants/length'
import { PROGRAM_NAME, PROGRAM_VERSION } from '@/constants/program'
import type {
  TCompanyWithDeviceCredentials,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { normalizeLeftZeros } from '@/infra/normalize'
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
import { hoursBankAdjustmentRepository } from '@/repositories/hours-bank-adjustment-repository'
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
  TTimeSheet,
  TTimeSheetCompany,
  TTimeSheetEmployee,
  TTimeSheetFindParams
} from './types'

const toCompany = (
  company: TCompanyWithDeviceCredentials
): TTimeSheetCompany => {
  // The device marks a CNPJ with 1 and a CPF with 0
  const isCnpj = company.tipoDoc !== 0
  return {
    name: company.name,
    documentType: isCnpj ? 'cnpj' : 'cpf',
    document: normalizeLeftZeros(
      company.cpfCnpj ?? '',
      isCnpj ? CNPJ_LENGTH : CPF_LENGTH
    ),
    cei: company.cei || null
  }
}

const findUsers = async (
  companyId: string,
  userId: string | undefined
): Promise<User[]> => {
  const users = await userRepository.findManyByCompanyId(companyId)
  if (!userId) return users
  const user = users.find(({ id }) => id === userId)
  if (!user) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return [user]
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
  const { companyId, userId, initialDate, finalDate } =
    findParamsSchema.parse(params)
  const period = resolvePeriod({ initialDate, finalDate })
  const [company, users, rules, regimeVersions] = await Promise.all([
    companyModel.findUniqueById(companyId),
    findUsers(companyId, userId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const userIds = users.map(({ id }) => id)
  const [companyDays, shiftDays, justifications, adjustments] =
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
      hoursBankAdjustmentRepository.findManyInPeriod({ userIds, ...period })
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
          regimeVersions,
          partTime: isCountedPartTime(user)
        })
      }
    })
    .filter((employee) => !!userId || isInTimeSheet(employee))
    .toSorted((a, b) => a.user.name.localeCompare(b.user.name))
  if (employees.length === 0) throw new TimeSheetEmptyError()

  return {
    company: toCompany(company),
    period,
    issuedAt: wallClockNow().format('YYYY-MM-DDTHH:mm'),
    nightWork: getNightWork(
      selectRegimeVersionInEffect(regimeVersions, period.initialDate)
    ),
    employees
  }
}

const hasDevicePunch = ({ employees }: TTimeSheet): boolean =>
  employees.some(({ days }) =>
    days.some(({ punchRecords, disregardedRecords }) =>
      [...punchRecords, ...disregardedRecords].some(
        (record) => !isIncluded(record)
      )
    )
  )

const generateAej = async (
  params: Omit<TTimeSheetFindParams, 'userId'>
): Promise<TAejFile> => {
  const { companyId } = findParamsSchema.parse(params)
  const certificate = await signingCertificateModel.findSummary({ companyId })
  if (!certificate) throw new SigningCertificateNotFoundError()
  const [sheet, company] = await Promise.all([
    find({ ...params, userId: undefined }),
    companyModel.findUniqueById(companyId)
  ])
  const withoutCpf = sheet.employees.filter(({ user }) => !user.cpf)
  if (withoutCpf.length > 0) {
    throw new AejMissingCpfError(withoutCpf.map(({ user }) => user.name))
  }
  const serialNumber = company.deviceCredentials?.serialNumber ?? null
  if (!serialNumber && hasDevicePunch(sheet)) {
    throw new AejMissingSerialNumberError()
  }

  const generatedAt = new Date()
  const content = Buffer.from(
    buildAej({
      sheet,
      serialNumber,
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

export const timeSheetModel = { find, generateAej }
