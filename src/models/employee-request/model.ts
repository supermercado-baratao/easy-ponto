import { z } from 'zod'

import type {
  EmployeeRequest,
  Justification,
  JustificationType,
  ShiftAdjustment,
  TShiftAssignmentWithPattern,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { minutesToTime, timeToMinutes } from '@/infra/time'
import { findWorkAssignment } from '@/models/absence/utils'
import type { TAuditActor } from '@/models/audit-event/utils'
import { findHoliday } from '@/models/holiday/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { buildJustificationEvent } from '@/models/justification/model'
import { findOverlappingJustification } from '@/models/justification/utils'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { allowsTreatment } from '@/models/punch-reason/utils'
import type { TRestDaysOfUser } from '@/models/rest-restriction/utils'
import { restRuleModel } from '@/models/rest-rule/model'
import type { TRestPlan } from '@/models/rest-rule/types'
import { getRestPlanningFinalDate } from '@/models/rest-rule/utils'
import {
  buildAdjustmentEvent,
  shiftAssignmentModel
} from '@/models/shift-assignment/model'
import { resolveDay } from '@/models/shift-assignment/utils'
import { employeeRequestRepository } from '@/repositories/employee-request-repository'
import { holidayRepository } from '@/repositories/holiday-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'
import { punchReasonRepository } from '@/repositories/punch-reason-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  findRestSwapWarnings,
  getRestSwapCheckPeriod,
  getRestSwapIssue,
  type TRestSwapDay,
  type TRestSwapIssue,
  type TRestSwapRole,
  type TRestSwapWarning
} from './_utils/rest-swap'
import {
  EmployeeRequestClosedError,
  EmployeeRequestMinuteTakenError,
  EmployeeRequestNotFoundError,
  EmployeeRequestNotPendingError,
  EmployeeRequestOverlapError,
  EmployeeRequestRestSwapError,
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
  refuseSchema,
  restSwapFindManySchema,
  restSwapOptionsSchema,
  restSwapSchema
} from './schema'
import type {
  TAbsenceJustificationRequestData,
  TEmployeeRequestApproveData,
  TEmployeeRequestCancelData,
  TEmployeeRequestFindManyByCompanyParams,
  TEmployeeRequestFindManyByUserParams,
  TEmployeeRequestRefuseData,
  TEmployeeRequestWithUser,
  TPunchInclusionRequestData,
  TRestSwapAdjustment,
  TRestSwapFindManyParams,
  TRestSwapOptions,
  TRestSwapOptionsParams,
  TRestSwapRequestData
} from './types'
import { findPendingDuplicate, isPending } from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const MONTH_FORMAT = 'YYYY-MM'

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
  user: Pick<User, 'id' | 'companyId'>,
  datetime: Date
): Promise<boolean> => {
  const records = await punchRecordRepository.findActiveAt({
    companyId: user.companyId,
    userId: user.id,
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

const DUPLICATE_MESSAGES: Record<string, string> = {
  'punch-inclusion': 'Você já pediu essa batida, e a solicitação está pendente',
  'absence-justification': 'Você já tem uma solicitação pendente nesse período',
  'rest-swap': 'Você já tem uma troca de folga pendente com um desses dias'
}

const assertNoPendingDuplicate = async (
  request: Pick<
    EmployeeRequest,
    'companyId' | 'userId' | 'type' | 'startDate' | 'endDate' | 'time'
  > &
    Partial<Pick<EmployeeRequest, 'newRestDate'>>,
  field: string
): Promise<void> => {
  const requests = await employeeRequestRepository.findManyByUser(request)
  if (!findPendingDuplicate(request, requests)) return
  throw toFieldError(field, DUPLICATE_MESSAGES[request.type], request.startDate)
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

type TRestSwapContext = {
  today: string
  finalDate: string
  assignments: TShiftAssignmentWithPattern[]
  check: (date: string, role: TRestSwapRole) => TRestSwapIssue | null
}

const loadRestSwapContext = async (
  user: Pick<User, 'id' | 'companyId'>
): Promise<TRestSwapContext> => {
  const { id: userId, companyId } = user
  const today = wallClockNow().format(DATE_FORMAT)
  const finalDate = getRestPlanningFinalDate(today)
  const [assignments, adjustments, holidays, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds([userId]),
    shiftAssignmentRepository.findAdjustmentsByUserId({ userId }),
    holidayRepository.findManyByCompanyId(companyId),
    shiftAssignmentModel.findHolidayOffCheck(companyId)
  ])
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const getDay = (date: string): TRestSwapDay => ({
    date,
    kind: resolveDay({ date, assignments, adjustments, isHolidayOff }).kind,
    holiday: !!findHoliday(date, holidays),
    adjustmentOrigin:
      adjustments.find((adjustment) => adjustment.date === date)?.origin ??
      null,
    hasWorkAssignment: !!findWorkAssignment(assignments, date)
  })
  return {
    today,
    finalDate,
    assignments,
    check: (date, role) =>
      getRestSwapIssue(getDay(date), role, {
        today,
        finalDate,
        closed: isInClosedPeriod(date, lastClosing)
      })
  }
}

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const getRestSwapFieldMessage = (
  issue: TRestSwapIssue,
  finalDate: string
): string => {
  switch (issue) {
    case 'past': {
      return 'Escolha um dia depois de hoje'
    }
    case 'too-late': {
      return `Escolha um dia até ${formatDate(finalDate)}`
    }
    case 'closed': {
      return 'Essa data está num período fechado do banco de horas'
    }
    case 'adjusted': {
      return 'Esse dia já foi ajustado pelo RH'
    }
    case 'holiday': {
      return 'Esse dia é feriado'
    }
    case 'not-rest': {
      return 'Esse dia não é uma folga da sua escala'
    }
    case 'no-workday': {
      return 'A sua escala não tem um dia de trabalho para pôr no lugar dessa folga'
    }
    case 'not-workday': {
      return 'Esse dia não é de trabalho na sua escala'
    }
  }
}

const getRestSwapProblem = (issue: TRestSwapIssue, date: string): string => {
  const day = formatDate(date)
  switch (issue) {
    case 'past': {
      return `o dia ${day} já passou`
    }
    case 'too-late': {
      return `o dia ${day} passou do prazo da escala planejada`
    }
    case 'closed': {
      return `o dia ${day} está num período fechado do banco de horas`
    }
    case 'adjusted': {
      return `o dia ${day} já tem um ajuste no calendário`
    }
    case 'holiday': {
      return `o dia ${day} é feriado`
    }
    case 'not-rest': {
      return `o dia ${day} não é mais folga da escala`
    }
    case 'no-workday': {
      return `a escala não tem um dia de trabalho para pôr no lugar da folga de ${day}`
    }
    case 'not-workday': {
      return `o dia ${day} não é mais dia de trabalho da escala`
    }
  }
}

const findRestSwapOptions = async (
  params: TRestSwapOptionsParams
): Promise<TRestSwapOptions> => {
  const { companyId, userId } = restSwapOptionsSchema.parse(params)
  const user = await findUserInCompany(userId, companyId)
  const { today, finalDate, check } = await loadRestSwapContext(user)
  const options: TRestSwapOptions = { restDates: [], newRestDates: [] }
  for (
    let day = dayjs(today).add(1, 'day');
    day.format(DATE_FORMAT) <= finalDate;
    day = day.add(1, 'day')
  ) {
    const date = day.format(DATE_FORMAT)
    if (!check(date, 'rest')) options.restDates.push(date)
    if (!check(date, 'new-rest')) options.newRestDates.push(date)
  }
  return options
}

const requestRestSwap = async (
  data: TRestSwapRequestData
): Promise<EmployeeRequest> => {
  const { companyId, userId, restDate, newRestDate, note } =
    restSwapSchema.parse(data)
  const user = await findUserInCompany(userId, companyId)
  const { finalDate, check } = await loadRestSwapContext(user)
  const days = [
    { field: 'restDate', date: restDate, role: 'rest' },
    { field: 'newRestDate', date: newRestDate, role: 'new-rest' }
  ] as const
  for (const { field, date, role } of days) {
    const issue = check(date, role)
    if (issue) {
      throw toFieldError(field, getRestSwapFieldMessage(issue, finalDate), date)
    }
  }
  const request = {
    companyId,
    userId,
    type: 'rest-swap',
    startDate: restDate,
    endDate: restDate,
    time: null,
    newRestDate
  }
  await assertNoPendingDuplicate(request, 'restDate')
  return await employeeRequestRepository.create({ ...request, note })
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

type TApprovalWrite = Parameters<typeof employeeRequestRepository.approve>[2]

const buildSwapEvents =
  (companyId: string, actor: TAuditActor) =>
  ({
    saved,
    replaced
  }: {
    saved: ShiftAdjustment[]
    replaced: ShiftAdjustment[]
  }): ReturnType<typeof buildAdjustmentEvent>[] =>
    saved.map((after) =>
      buildAdjustmentEvent({
        actor,
        companyId,
        before: replaced.find(({ date }) => date === after.date) ?? null,
        after
      })
    )

// The day off becomes the usual workday and the workday a day off, as in the swap of an absence (#136)
const planRestSwapApproval = async (
  request: TEmployeeRequestWithUser,
  user: User,
  actor: TAuditActor
): Promise<TApprovalWrite> => {
  const { startDate: restDate, newRestDate } = request
  if (!newRestDate) {
    throw new Error(`EmployeeRequest ${request.id} without the new rest date`)
  }
  const { assignments, check } = await loadRestSwapContext(user)
  const days = [
    { date: restDate, role: 'rest' },
    { date: newRestDate, role: 'new-rest' }
  ] as const
  for (const { date, role } of days) {
    const issue = check(date, role)
    if (issue === 'closed') {
      throw new EmployeeRequestClosedError(
        `EmployeeRequest ${request.id} on ${date}`
      )
    }
    if (issue) {
      throw new EmployeeRequestRestSwapError(
        getRestSwapProblem(issue, date),
        `EmployeeRequest ${request.id}: ${issue} on ${date}`
      )
    }
  }
  return {
    restSwap: {
      userId: user.id,
      offDate: newRestDate,
      workDate: restDate,
      shiftAssignmentId: findWorkAssignment(assignments, restDate)!.id
    },
    audit: buildSwapEvents(request.companyId, actor)
  }
}

const planApproval = async (
  request: TEmployeeRequestWithUser,
  actor: TAuditActor
): Promise<TApprovalWrite> => {
  const user = await findUserInCompany(request.userId, request.companyId)
  if (request.type === 'rest-swap') {
    return await planRestSwapApproval(request, user, actor)
  }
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
        userId: user.id,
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
    audit: (row: Justification) =>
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

const toPlanDays = (plan: TRestPlan): TRestDaysOfUser[] => {
  const days = new Map<string, TRestDaysOfUser['days']>()
  for (const { users } of plan.months) {
    for (const { userId, days: monthDays } of users) {
      days.set(userId, [...(days.get(userId) ?? []), ...monthDays])
    }
  }
  return [...days].map(([userId, userDays]) => ({ userId, days: userDays }))
}

const toSwapAdjustment = (
  userId: string,
  date: string,
  shiftAssignmentId: string | null
): NonNullable<Parameters<typeof restRuleModel.planMonths>[1]>[number] => ({
  userId,
  date,
  kind: shiftAssignmentId ? 'work' : 'off',
  shiftAssignmentId,
  origin: 'request',
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
})

// The plan of the months the swap changes, as the pending items read it, with and without the swap, so the
// review shows the breaks the approval adds. The Sunday rest needs the weeks of the longest interval before the period
const findSwapWarnings = async (
  request: Pick<EmployeeRequest, 'companyId' | 'userId' | 'startDate'> & {
    newRestDate: string
  },
  regimeVersions: Awaited<
    ReturnType<typeof journeyRegimeModel.findManyByCompanyId>
  >
): Promise<TRestSwapWarning[]> => {
  const { companyId, userId, startDate, newRestDate } = request
  const period = getRestSwapCheckPeriod([startDate, newRestDate])
  const weeks = Math.max(
    1,
    ...regimeVersions.flatMap(
      ({ sundayRestInterval, womenSundayRestInterval }) => [
        sundayRestInterval,
        womenSundayRestInterval
      ]
    )
  )
  const months: string[] = []
  for (
    let month = dayjs(period.initialDate)
      .subtract(weeks, 'week')
      .startOf('month');
    month.format(DATE_FORMAT) <= period.finalDate;
    month = month.add(1, 'month')
  ) {
    months.push(month.format(MONTH_FORMAT))
  }
  const before = await restRuleModel.planMonths({ companyId, months })
  const user = before.activeUsers.find(({ id }) => id === userId)
  const assignments =
    before.months[0].users.find((item) => item.userId === userId)
      ?.assignments ?? []
  const assignment = findWorkAssignment(assignments, startDate)
  if (!user || !assignment) return []
  const after = await restRuleModel.planMonths({ companyId, months }, [
    toSwapAdjustment(userId, startDate, assignment.id),
    toSwapAdjustment(userId, newRestDate, null)
  ])
  return findRestSwapWarnings({
    userId,
    female: user.sex === 'female',
    contract: user,
    regimeVersions,
    restrictions: before.restrictions,
    userNames: new Map(before.users.map(({ id, name }) => [id, name])),
    before: toPlanDays(before),
    after: toPlanDays(after),
    ...period
  })
}

// Only a pending swap is reviewed, so only it gets the warnings
const findRestSwapWarningsByRequest = async ({
  companyId,
  requests
}: {
  companyId: string
  requests: Pick<
    EmployeeRequest,
    'id' | 'type' | 'status' | 'userId' | 'startDate' | 'newRestDate'
  >[]
}): Promise<Map<string, TRestSwapWarning[]>> => {
  const id = z.uuidv4().parse(companyId)
  const swaps = requests.filter(
    (request) => request.type === 'rest-swap' && isPending(request)
  )
  if (swaps.length === 0) return new Map()
  const regimeVersions = await journeyRegimeModel.findManyByCompanyId(id)
  const warnings = await Promise.all(
    swaps.map(
      async ({ id: requestId, userId, startDate, newRestDate }) =>
        [
          requestId,
          newRestDate
            ? await findSwapWarnings(
                { companyId: id, userId, startDate, newRestDate },
                regimeVersions
              )
            : []
        ] as const
    )
  )
  return new Map(warnings)
}

const findRestSwapAdjustments = async (
  params: TRestSwapFindManyParams
): Promise<TRestSwapAdjustment[]> => {
  const { companyId, userId, initialDate, finalDate } =
    restSwapFindManySchema.parse(params)
  await findUserInCompany(userId, companyId)
  const saved = await shiftAssignmentRepository.findAdjustmentsByUserId({
    userId,
    initialDate,
    finalDate
  })
  const adjustments = saved.filter(
    (adjustment): adjustment is typeof adjustment & { linkedDate: string } =>
      adjustment.origin === 'request' && adjustment.linkedDate !== null
  )
  const notes = await employeeRequestRepository.findNotes({
    ids: adjustments.flatMap(({ employeeRequestId }) =>
      employeeRequestId ? [employeeRequestId] : []
    ),
    companyId
  })
  return adjustments.map(({ date, kind, linkedDate, employeeRequestId }) => ({
    date,
    kind,
    linkedDate,
    note: notes.find(({ id }) => id === employeeRequestId)?.note ?? null
  }))
}

const countPending = async (companyId: string): Promise<number> =>
  await employeeRequestRepository.countPending(z.uuidv4().parse(companyId))

export const employeeRequestModel = {
  requestPunchInclusion,
  requestAbsenceJustification,
  requestRestSwap,
  findRestSwapOptions,
  findRestSwapWarningsByRequest,
  findRestSwapAdjustments,
  cancel,
  approve,
  refuse,
  findManyByUser,
  findManyByCompany,
  countPending
}
