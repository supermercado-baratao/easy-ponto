import { z } from 'zod'

import type {
  EmployeeRequest,
  JustificationType,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { minutesToTime, timeToMinutes } from '@/infra/time'
import type { TAuditActor } from '@/models/audit-event/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { buildJustificationEvent } from '@/models/justification/model'
import { findOverlappingJustification } from '@/models/justification/utils'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { allowsTreatment } from '@/models/punch-reason/utils'
import { employeeRequestRepository } from '@/repositories/employee-request-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'
import { punchReasonRepository } from '@/repositories/punch-reason-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  EmployeeRequestClosedError,
  EmployeeRequestMinuteTakenError,
  EmployeeRequestNotFoundError,
  EmployeeRequestNotPendingError,
  EmployeeRequestOverlapError,
  EmployeeRequestTypeRemovedError,
  JustificationTypeNotRequestableError
} from './errors'
import {
  absenceJustificationSchema,
  approveSchema,
  cancelSchema,
  findManyByCompanySchema,
  findManyByUserSchema,
  punchInclusionSchema,
  refuseSchema
} from './schema'
import type {
  TAbsenceJustificationRequestData,
  TEmployeeRequestApproveData,
  TEmployeeRequestCancelData,
  TEmployeeRequestFindManyByCompanyParams,
  TEmployeeRequestFindManyByUserParams,
  TEmployeeRequestRefuseData,
  TEmployeeRequestWithUser,
  TPunchInclusionRequestData
} from './types'
import { findPendingDuplicate, isPending } from './utils'

const toFieldError = (
  field: string,
  message: string,
  input: unknown
): z.ZodError =>
  new z.ZodError([{ code: 'custom', path: [field], message, input }])

const toDatetime = (date: string, minutes: number): Date =>
  dayjs(`${date}T${minutesToTime(minutes)}`).toDate()

const findUserInCompany = async (
  userId: string,
  companyId: string
): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId === companyId) return user
  throw new NotFoundError({
    message: 'O funcionário não foi encontrado.',
    cause: `User ${userId} not found in company ${companyId}`
  })
}

const isClosed = async (companyId: string, date: string): Promise<boolean> =>
  isInClosedPeriod(date, await hoursBankClosingRepository.findLast(companyId))

const isMinuteTaken = async (
  user: Pick<User, 'companyId' | 'pis'>,
  datetime: Date
): Promise<boolean> => {
  const records = await punchRecordRepository.findActiveAt({
    companyId: user.companyId,
    pis: user.pis,
    datetime
  })
  return records.length > 0
}

const findOverlap = async ({
  userId,
  startDate,
  endDate
}: Pick<EmployeeRequest, 'userId' | 'startDate' | 'endDate'>): Promise<
  string | null
> => {
  const justifications = await justificationRepository.findManyInPeriod({
    userId,
    initialDate: startDate,
    finalDate: endDate
  })
  const overlapping = findOverlappingJustification(
    { startDate, endDate, startTime: null, endTime: null },
    justifications
  )
  return overlapping
    ? `${overlapping.type.name} (${dayjs(overlapping.startDate).format('DD/MM/YYYY')})`
    : null
}

const assertNoPendingDuplicate = async (
  request: Pick<
    EmployeeRequest,
    'companyId' | 'userId' | 'type' | 'startDate' | 'endDate' | 'time'
  >,
  field: string
): Promise<void> => {
  const requests = await employeeRequestRepository.findManyByUser(request)
  if (!findPendingDuplicate(request, requests)) return
  throw toFieldError(
    field,
    request.type === 'punch-inclusion'
      ? 'Você já pediu essa batida, e a solicitação está pendente'
      : 'Você já tem uma solicitação pendente nesse período',
    request.startDate
  )
}

const requestPunchInclusion = async (
  data: TPunchInclusionRequestData
): Promise<EmployeeRequest> => {
  const { companyId, userId, date, time, reasonId, note } =
    punchInclusionSchema.parse(data)
  const user = await findUserInCompany(userId, companyId)
  const minutes = timeToMinutes(time)
  const datetime = toDatetime(date, minutes)
  if (dayjs(datetime).isAfter(wallClockNow())) {
    throw toFieldError('time', 'A batida não pode ser no futuro', time)
  }
  const reason = await punchReasonRepository.findUnique({
    id: reasonId,
    companyId
  })
  if (!reason || !allowsTreatment(reason, 'inclusion')) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${reasonId} for inclusion not found in company ${companyId}`
    )
  }
  if (await isClosed(companyId, date)) {
    throw toFieldError(
      'date',
      'Essa data está num período fechado do banco de horas',
      date
    )
  }
  if (await isMinuteTaken(user, datetime)) {
    throw toFieldError('time', 'Já existe uma batida nesse horário', time)
  }
  const request = {
    companyId,
    userId,
    type: 'punch-inclusion',
    startDate: date,
    endDate: date,
    time: minutes
  }
  await assertNoPendingDuplicate(request, 'time')
  return await employeeRequestRepository.create({
    ...request,
    punchReason: reason.name,
    note
  })
}

const findRequestableType = async (
  typeId: string,
  companyId: string
): Promise<JustificationType> => {
  const type = await justificationTypeRepository.findUnique({
    id: typeId,
    companyId
  })
  if (type?.requestable) return type
  throw new JustificationTypeNotRequestableError(
    `JustificationType ${typeId} not requestable in company ${companyId}`
  )
}

const requestAbsenceJustification = async (
  data: TAbsenceJustificationRequestData
): Promise<EmployeeRequest> => {
  const { companyId, userId, typeId, startDate, endDate, note } =
    absenceJustificationSchema.parse(data)
  await findUserInCompany(userId, companyId)
  await findRequestableType(typeId, companyId)
  if (await isClosed(companyId, startDate)) {
    throw toFieldError(
      'startDate',
      'Essa data está num período fechado do banco de horas',
      startDate
    )
  }
  const overlap = await findOverlap({ userId, startDate, endDate })
  if (overlap) {
    throw toFieldError(
      'startDate',
      `Já existe uma justificativa nesse período: ${overlap}`,
      startDate
    )
  }
  const request = {
    companyId,
    userId,
    type: 'absence-justification',
    startDate,
    endDate,
    time: null
  }
  await assertNoPendingDuplicate(request, 'startDate')
  return await employeeRequestRepository.create({
    ...request,
    justificationTypeId: typeId,
    note
  })
}

const cancel = async (
  data: TEmployeeRequestCancelData
): Promise<EmployeeRequest> => {
  const { id, companyId, userId } = cancelSchema.parse(data)
  const saved = await employeeRequestRepository.findUnique({ id, companyId })
  // Another employee's request is reported as missing, so its existence isn't revealed
  if (saved?.userId !== userId) {
    throw new EmployeeRequestNotFoundError(
      `EmployeeRequest ${id} not found for user ${userId}`
    )
  }
  const request = await employeeRequestRepository.cancel({
    id,
    companyId,
    userId
  })
  if (!request) {
    throw new EmployeeRequestNotPendingError(
      `EmployeeRequest ${id} is ${saved.status}`
    )
  }
  return request
}

const findPending = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<TEmployeeRequestWithUser> => {
  const request = await employeeRequestRepository.findUnique({ id, companyId })
  if (!request) {
    throw new EmployeeRequestNotFoundError(
      `EmployeeRequest ${id} not found in company ${companyId}`
    )
  }
  if (!isPending(request)) {
    throw new EmployeeRequestNotPendingError(
      `EmployeeRequest ${id} is ${request.status}`
    )
  }
  return request
}

const toReview = (
  actor: TAuditActor
): { reviewerId: string; reviewerName: string } => ({
  reviewerId: actor.id,
  reviewerName: actor.name
})

const planApproval = async (
  request: TEmployeeRequestWithUser,
  actor: TAuditActor
): Promise<Parameters<typeof employeeRequestRepository.approve>[2]> => {
  const user = await findUserInCompany(request.userId, request.companyId)
  if (await isClosed(request.companyId, request.startDate)) {
    throw new EmployeeRequestClosedError(
      `EmployeeRequest ${request.id} on ${request.startDate}`
    )
  }
  if (request.type === 'punch-inclusion') {
    const datetime = toDatetime(request.startDate, request.time ?? 0)
    if (await isMinuteTaken(user, datetime)) {
      throw new EmployeeRequestMinuteTakenError(
        `EmployeeRequest ${request.id} at ${datetime.toISOString()}`
      )
    }
    return {
      punchRecord: {
        companyId: user.companyId,
        pis: user.pis,
        datetime,
        origin: 'included',
        reason: request.punchReason
      },
      event: {
        action: 'include',
        source: 'request',
        datetime,
        reason: request.punchReason,
        actorId: actor.id,
        actorName: actor.name
      }
    }
  }
  const type = request.justificationType
  if (!type) {
    throw new EmployeeRequestTypeRemovedError(
      `EmployeeRequest ${request.id} without type`
    )
  }
  const overlap = await findOverlap(request)
  if (overlap) {
    throw new EmployeeRequestOverlapError(
      overlap,
      `EmployeeRequest ${request.id} overlaps ${overlap}`
    )
  }
  return {
    justification: {
      userId: request.userId,
      typeId: type.id,
      startDate: request.startDate,
      endDate: request.endDate,
      startTime: null,
      endTime: null,
      note: request.note ?? ''
    },
    audit: (row) =>
      buildJustificationEvent({
        actor,
        companyId: request.companyId,
        action: 'create',
        typeName: type.name,
        after: row
      })
  }
}

const approve = async (
  data: TEmployeeRequestApproveData,
  actor: TAuditActor
): Promise<EmployeeRequest> => {
  const { id, companyId } = approveSchema.parse(data)
  const request = await findPending({ id, companyId })
  const write = await planApproval(request, actor)
  const approved = await employeeRequestRepository.approve(
    { id, companyId },
    toReview(actor),
    write
  )
  if (!approved) {
    throw new EmployeeRequestNotPendingError(
      `EmployeeRequest ${id} was reviewed meanwhile`
    )
  }
  return approved
}

const refuse = async (
  data: TEmployeeRequestRefuseData,
  actor: TAuditActor
): Promise<EmployeeRequest> => {
  const { id, companyId, reviewNote } = refuseSchema.parse(data)
  await findPending({ id, companyId })
  const refused = await employeeRequestRepository.refuse(
    { id, companyId },
    { ...toReview(actor), reviewNote }
  )
  if (!refused) {
    throw new EmployeeRequestNotPendingError(
      `EmployeeRequest ${id} was reviewed meanwhile`
    )
  }
  return refused
}

const findManyByUser = async (
  params: TEmployeeRequestFindManyByUserParams
): Promise<TEmployeeRequestWithUser[]> =>
  await employeeRequestRepository.findManyByUser(
    findManyByUserSchema.parse(params)
  )

const findManyByCompany = async (
  params: TEmployeeRequestFindManyByCompanyParams
): Promise<TEmployeeRequestWithUser[]> => {
  const { companyId, status } = findManyByCompanySchema.parse(params)
  return await employeeRequestRepository.findManyByCompany({
    companyId,
    status: status ?? undefined
  })
}

const countPending = async (companyId: string): Promise<number> =>
  await employeeRequestRepository.countPending(z.uuidv4().parse(companyId))

export const employeeRequestModel = {
  requestPunchInclusion,
  requestAbsenceJustification,
  cancel,
  approve,
  refuse,
  findManyByUser,
  findManyByCompany,
  countPending
}
