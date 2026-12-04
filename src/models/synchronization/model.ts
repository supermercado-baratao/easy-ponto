import { z } from 'zod'

import type {
  Company,
  Justification,
  JustificationCodeMapping,
  JustificationType,
  PunchReason,
  PunchReasonMapping,
  TCompanyWithDeviceCredentials,
  TInputData,
  User
} from '@/infra/database/types'
import { NotFoundError, ValidationError } from '@/infra/errors'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import { updateSchema as companyUpdateSchema } from '@/models/company/schema'
import type {
  TCompanyChange,
  TDeviceCompanyField
} from '@/models/company/types'
import {
  DEVICE_COMPANY_FIELDS,
  diffDeviceCompany
} from '@/models/company/utils'
import { deviceModel } from '@/models/device/model'
import type {
  TDeviceAdapter,
  TDeviceCompany,
  TDeviceUser
} from '@/models/device/types'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { holidayModel } from '@/models/holiday/model'
import { findHolidayOnDate } from '@/models/holiday/utils'
import { createSchema as justificationCreateSchema } from '@/models/justification/schema'
import { findOverlappingJustification } from '@/models/justification/utils'
import { justificationTypeModel } from '@/models/justification-type/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import { createIncludedSchema } from '@/models/punch-record/schema'
import { recordRetentionModel } from '@/models/record-retention/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { timeCardReportModel } from '@/models/time-card-report/model'
import type { TTimeCardReportFormat } from '@/models/time-card-report/types'
import { userModel } from '@/models/user/model'
import { justificationCodeMappingRepository } from '@/repositories/justification-code-mapping-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchReasonMappingRepository } from '@/repositories/punch-reason-mapping-repository'
import { synchronizationRepository } from '@/repositories/synchronization-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'

import {
  filterDiscardedRecords,
  getFormerUsersToCreate,
  mapParsedAfdToPunchRecordCreateMany,
  parseAfd,
  parseAfdEmployeeRecords
} from './_utils/afd'
import {
  collectMotives,
  getDisregardedMotive,
  getImportedPunchReason,
  getIncludedMotive,
  getMotiveKey,
  getUsersToUpdate,
  matchUsers,
  planPunchRecords,
  resolveMotives
} from './_utils/report'
import { getShiftPatternsToImport } from './_utils/shift-pattern'
import { mapDeviceUserToUser, mapDeviceUserToUserFields } from './_utils/user'
import { companySynchronizationSchema, importFileSchema } from './schema'
import {
  TAfdSynchronizationParams,
  TCompanySynchronizationParams,
  TFileImportResult,
  TFileSynchronizationParams,
  TMotiveResolutions,
  TReportMotive,
  TUserSynchronizationParams
} from './types'

const loadSavedAndDeviceCompany = async ({
  companyId,
  credentials
}: TCompanySynchronizationParams): Promise<
  [TCompanyWithDeviceCredentials, TDeviceCompany]
> =>
  await Promise.all([
    companyModel.findUniqueById(companyId),
    deviceModel.connect(credentials).loadCompany()
  ])

const loadCompanyChanges = async (
  params: TCompanySynchronizationParams
): Promise<TCompanyChange[]> => {
  const [company, deviceCompany] = await loadSavedAndDeviceCompany(params)
  return diffDeviceCompany(company, deviceCompany)
}

// The device has no registration, so the saved one is kept like every field the user chose to keep
const synchronizeCompany = async ({
  fields = DEVICE_COMPANY_FIELDS,
  ...params
}: TCompanySynchronizationParams & {
  fields?: readonly TDeviceCompanyField[]
}): Promise<Company> => {
  const input = companySynchronizationSchema.parse({ fields })
  const [company, deviceCompany] = await loadSavedAndDeviceCompany(params)
  const chosen = Object.fromEntries(
    input.fields.map((field) => [field, deviceCompany[field]])
  )
  try {
    return await companyModel.save({
      id: company.id,
      name: company.name,
      address: company.address ?? '',
      cpf: company.cpf ?? '',
      tipoDoc: company.tipoDoc ?? '',
      cpfCnpj: company.cpfCnpj ?? '',
      cei: company.cei ?? '',
      registration: company.registration,
      ...chosen
    })
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error
    throw new ValidationError({
      cause: error,
      message: 'Os dados escolhidos não formam um cadastro válido.',
      action:
        'Use os dados do relógio nos campos vazios ou inválidos, ou corrija-os no formulário da empresa.'
    })
  }
}

const saveDeviceUsers = async (
  device: TDeviceAdapter,
  companyId: string
): Promise<User[]> => {
  const deviceUsers = await device.loadUsers()
  const foundUsers = await userModel.findManyByCompanyId(companyId)

  const deviceUsersToCreate: TDeviceUser[] = []
  const usersToUpdate: (Partial<TInputData<User>> & { id: string })[] = []

  for (const deviceUser of deviceUsers) {
    const fields = mapDeviceUserToUserFields(deviceUser, companyId)
    const foundUser = foundUsers.find((user) => user.pis === fields.pis)
    if (!foundUser) {
      deviceUsersToCreate.push(deviceUser)
      continue
    }
    usersToUpdate.push({
      ...fields,
      id: foundUser.id,
      cpf: fields.cpf ?? foundUser.cpf
    })
  }

  const usersToCreate = mapDeviceUserToUser(deviceUsersToCreate, companyId)

  await Promise.all([
    usersToCreate.length > 0 && userModel.createMany(usersToCreate),
    usersToUpdate.length > 0 && userModel.updateMany(usersToUpdate)
  ])

  await accountModel.createEmployeeAccounts(companyId)

  return await userModel.findManyByCompanyId(companyId)
}

const synchronizeUsers = async ({
  companyId,
  credentials
}: TUserSynchronizationParams): Promise<User[]> =>
  await saveDeviceUsers(deviceModel.connect(credentials), companyId)

const synchronizeAfd = async ({
  params,
  credentials,
  companyId
}: TAfdSynchronizationParams): Promise<void> => {
  // One adapter for both calls, so they share a single session on the device
  const device = deviceModel.connect(credentials)
  const [users, afd, serialNumber] = await Promise.all([
    saveDeviceUsers(device, companyId),
    device.loadAfd(params),
    device.loadSerialNumber()
  ])
  // The AEJ names the REP that recorded the punches, so the number follows the device the company uses
  if (credentials && credentials.serialNumber !== serialNumber) {
    await deviceCredentialsModel.saveSerialNumber({
      id: credentials.id,
      serialNumber
    })
  }
  const parsedAfd = filterDiscardedRecords(
    parseAfd(afd),
    await recordRetentionModel.findDiscardsByCompanyId(companyId)
  )
  const formerUsers = getFormerUsersToCreate({
    records: parsedAfd,
    employeeRecords: parseAfdEmployeeRecords(afd),
    users,
    companyId
  })
  if (formerUsers.length > 0) await userModel.createMany(formerUsers)
  const punchRecords = mapParsedAfdToPunchRecordCreateMany(parsedAfd, companyId)
  if (punchRecords.length > 0) {
    await punchRecordModel.createManyExistentsInAfd(punchRecords)
  }
}

type TResolvedCodes = {
  typesByCode: Map<string, Pick<JustificationType, 'id'>>
  codeMappings: TInputData<JustificationCodeMapping>[]
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name'>[]
}

// A code is resolved by the user's choice in this import, then by the choice of an earlier one,
// then by a type named like the code. The choices are saved, so each code is asked only once (#98)
const resolveCodes = async ({
  codes,
  format,
  companyId,
  resolutions
}: {
  codes: string[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: z.infer<typeof importFileSchema>['resolutions']
}): Promise<TResolvedCodes> => {
  const [savedTypes, mappings] = await Promise.all([
    justificationTypeModel.findManyByCompanyId(companyId),
    justificationCodeMappingRepository.findManyByFormat({ companyId, format })
  ])
  const savedTypesById = new Map(savedTypes.map((type) => [type.id, type]))
  // A report code spelled exactly like a type name needs no question, so the match is case-sensitive like the codes (FOLGA is not Folga)
  const savedTypesByName = new Map(savedTypes.map((type) => [type.name, type]))
  const mappedTypeIds = new Map(
    mappings.map(({ code, typeId }) => [code, typeId])
  )
  const findSavedType = (code: string): JustificationType | undefined => {
    const typeId = mappedTypeIds.get(code)
    return typeId ? savedTypesById.get(typeId) : savedTypesByName.get(code)
  }

  const typesByCode: TResolvedCodes['typesByCode'] = new Map()
  const codeMappings: TResolvedCodes['codeMappings'] = []
  const unknownCodes: string[] = []
  for (const code of codes) {
    const typeId = resolutions[code]
    if (!typeId) {
      const type = findSavedType(code)
      if (type) typesByCode.set(code, type)
      else unknownCodes.push(code)
      continue
    }
    const type = savedTypesById.get(typeId)
    if (!type) {
      throw new NotFoundError({
        message: 'O tipo de justificativa não foi encontrado.',
        cause: `JustificationType ${typeId} not found in company ${companyId}`
      })
    }
    typesByCode.set(code, type)
    codeMappings.push({ companyId, format, code, typeId })
  }
  return {
    typesByCode,
    codeMappings,
    unknownCodes,
    types: savedTypes.map(({ id, name }) => ({ id, name }))
  }
}

// The report's motives become the company's reasons the same way the codes become types, so each
// motive is asked only once (#67)
const resolvePunchReasons = async ({
  motives,
  format,
  companyId,
  resolutions
}: {
  motives: TReportMotive[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: TMotiveResolutions
}): Promise<
  ReturnType<typeof resolveMotives> & {
    reasons: PunchReason[]
    reasonMappings: TInputData<PunchReasonMapping>[]
  }
> => {
  const [reasons, mappings] = await Promise.all([
    punchReasonModel.findManyByCompanyId(companyId),
    punchReasonMappingRepository.findManyByFormat({ companyId, format })
  ])
  const chosenIds = Object.values(resolutions).flatMap((ids) =>
    Object.values(ids ?? {})
  )
  const missingId = chosenIds.find((id) =>
    reasons.every((reason) => reason.id !== id)
  )
  if (missingId) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${missingId} not found in company ${companyId}`
    )
  }
  const resolved = resolveMotives({ motives, reasons, mappings, resolutions })
  return {
    ...resolved,
    reasons,
    reasonMappings: resolved.chosen.map(({ treatment, motive, reasonId }) => ({
      companyId,
      format,
      treatment,
      motive,
      reasonId
    }))
  }
}

const findUnknownHolidays = async (
  companyId: string,
  dates: string[]
): Promise<string[]> => {
  if (dates.length === 0) return []
  const holidays = await holidayModel.findManyByCompanyId(companyId)
  return dates.filter((date) => !findHolidayOnDate(date, holidays))
}

const toCompanyUpdate = ({
  id,
  registration = null
}: z.infer<typeof companyUpdateSchema>): {
  id: string
  registration: string | null
} => ({ id, registration })

const isSameJustification = (
  justification: TInputData<Justification>,
  other: Justification
): boolean =>
  justification.typeId === other.typeId &&
  justification.startDate === other.startDate &&
  justification.endDate === other.endDate &&
  justification.startTime === other.startTime &&
  justification.endTime === other.endTime

const importFile = async ({
  file,
  format,
  company,
  credentials,
  resolutions,
  motiveResolutions
}: TFileSynchronizationParams): Promise<TFileImportResult> => {
  const validInput = importFileSchema.parse({
    resolutions,
    motiveResolutions
  })
  const [report, users] = await Promise.all([
    timeCardReportModel.read(format, file),
    synchronizeUsers({ companyId: company.id, credentials })
  ])
  const matches = matchUsers(users, report.users)
  const reportJustifications = report.justifications.filter(({ userName }) =>
    matches.has(userName)
  )

  const reportCodes = new Set(reportJustifications.map(({ code }) => code))
  const [codes, punchReasons, unknownHolidays] = await Promise.all([
    resolveCodes({
      codes: reportCodes.values().toArray(),
      format,
      companyId: company.id,
      resolutions: validInput.resolutions
    }),
    resolvePunchReasons({
      motives: collectMotives({
        punchRecords: report.punchRecords,
        disregardedRecords: report.disregardedRecords,
        matches,
        format
      }),
      format,
      companyId: company.id,
      resolutions: validInput.motiveResolutions
    }),
    findUnknownHolidays(company.id, report.holidays)
  ])
  if (
    codes.unknownCodes.length > 0 ||
    punchReasons.unknownMotives.length > 0 ||
    unknownHolidays.length > 0
  ) {
    return {
      status: 'unresolved',
      unknownCodes: codes.unknownCodes,
      types: codes.types,
      unknownMotives: punchReasons.unknownMotives,
      reasons: punchReasons.reasons.map(
        ({ id, name, inclusion, disregard }) => ({
          id,
          name,
          inclusion,
          disregard
        })
      ),
      unknownHolidays
    }
  }

  const { startDate, endDate } = report.period
  const matchedUsers = matches.values().toArray()
  const savedJustifications =
    await justificationRepository.findManyInPeriodByUserIds({
      userIds: matchedUsers.map(({ id }) => id),
      initialDate: startDate,
      finalDate: endDate
    })

  const [savedPatterns, savedAssignments] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    shiftAssignmentModel.findManyByUserIds(matchedUsers.map(({ id }) => id))
  ])
  const { shiftPatterns, shiftAssignments } = getShiftPatternsToImport({
    companyId: company.id,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments
  })

  let skippedJustifications = 0
  const justificationsToCreate: TInputData<Justification>[] = []
  for (const { userName, code, ...period } of reportJustifications) {
    const user = matches.get(userName)!
    const { userId, typeId, startDate, endDate, startTime, endTime, note } =
      justificationCreateSchema.parse({
        ...period,
        companyId: company.id,
        userId: user.id,
        typeId: codes.typesByCode.get(code)?.id
      })
    const justification = {
      userId,
      typeId,
      startDate,
      endDate,
      startTime,
      endTime,
      note
    }
    const overlapping = findOverlappingJustification(
      justification,
      savedJustifications.filter(({ userId }) => userId === user.id)
    )
    if (!overlapping) {
      justificationsToCreate.push(justification)
      continue
    }
    if (!isSameJustification(justification, overlapping)) {
      skippedJustifications++
    }
  }

  const findReasonText = (treatment: TPunchTreatment, motive: string): string =>
    punchReasons.reasonsByMotive.get(`${treatment}|${getMotiveKey(motive)}`)!
      .name
  const toTreatedPunch = (
    employeeName: string,
    datetime: Date,
    treatment: TPunchTreatment,
    motive: string
  ): { companyId: string; pis: string; datetime: Date; reason: string } => ({
    companyId: company.id,
    pis: matches.get(employeeName)!.pis,
    datetime,
    reason: findReasonText(treatment, motive)
  })
  const punchRecordPlan = planPunchRecords({
    included: report.punchRecords
      .filter(
        ({ afdDatetime, userName }) => !afdDatetime && matches.has(userName)
      )
      .map((record) =>
        toTreatedPunch(
          record.userName,
          record.datetime,
          'inclusion',
          getIncludedMotive(record, format)
        )
      ),
    disregarded: report.disregardedRecords
      .filter(({ userName }) => matches.has(userName))
      .map((record) =>
        toTreatedPunch(
          record.userName,
          record.datetime,
          'disregard',
          getDisregardedMotive(record, format)
        )
      ),
    savedRecords:
      matchedUsers.length > 0
        ? await punchRecordModel.findManyByPisList({
            companyId: company.id,
            pisList: matchedUsers.map(({ pis }) => pis)
          })
        : [],
    legacyReason: getImportedPunchReason(format)
  })

  const employments = await userEmploymentRepository.findManyByUserIds(
    matchedUsers.map(({ id }) => id)
  )
  const previousDismissals = new Map(
    employments.map(({ userId, dismissalDate }) => [userId, dismissalDate])
  )
  const updatedCompany = await synchronizationRepository.importFile({
    company:
      company.registration === report.company.registration
        ? null
        : toCompanyUpdate(
            companyUpdateSchema.parse({
              id: company.id,
              registration: report.company.registration
            })
          ),
    users: getUsersToUpdate(matches, report.users, previousDismissals),
    punchRecords: punchRecordPlan.create.map((record) => {
      const {
        companyId,
        pis,
        datetime,
        reason = null
      } = createIncludedSchema.parse(record)
      return { companyId, pis, datetime, reason, origin: 'included' }
    }),
    punchRecordReasons: punchRecordPlan.updateReasons,
    disregardedPunchRecords: punchRecordPlan.disregard,
    shiftPatterns: shiftPatterns.map((shiftPattern) => ({
      ...shiftPattern,
      companyId: company.id
    })),
    shiftAssignments,
    codeMappings: codes.codeMappings,
    reasonMappings: punchReasons.reasonMappings,
    justifications: justificationsToCreate
  })
  // The report may fill the CPF of an employee the device saved without one
  await accountModel.createEmployeeAccounts(company.id)

  return {
    status: 'imported',
    company: updatedCompany ?? company,
    skippedJustifications,
    skippedDisregards: punchRecordPlan.skippedDisregards
  }
}

export const synchronizationModel = {
  loadCompanyChanges,
  synchronizeCompany,
  synchronizeUsers,
  synchronizeAfd,
  importFile
}
