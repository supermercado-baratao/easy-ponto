import { z } from 'zod'

import type {
  CollectiveVacation,
  Justification,
  TCollectiveVacationWithRelations,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { KnownError, NotFoundError, ValidationError } from '@/infra/errors'
import type { TAuditActor } from '@/models/audit-event/utils'
import { findHoliday } from '@/models/holiday/utils'
import { buildJustificationEvent } from '@/models/justification/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isInactiveUser } from '@/models/user/utils'
import { getDescendantIds } from '@/models/user-group/utils'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import type { TConcessionAcquisitions } from '@/models/vacation-plan/types'
import {
  BLOCKED_DAYS_BEFORE_REST,
  findBlockedStart,
  getVacationLength,
  overlaps
} from '@/models/vacation-plan/utils'
import type {
  TAuditBuild,
  TAuditEventInsert
} from '@/repositories/audit-event-repository'
import {
  collectiveVacationRepository,
  type TCollectiveVacationJustifications
} from '@/repositories/collective-vacation-repository'
import { holidayRepository } from '@/repositories/holiday-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'
import { userGroupRepository } from '@/repositories/user-group-repository'
import { userRepository } from '@/repositories/user-repository'
import { vacationPlanRepository } from '@/repositories/vacation-plan-repository'

import {
  createSchema,
  findManyByYearSchema,
  previewSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TCollectiveVacationCheck,
  TCollectiveVacationCreateData,
  TCollectiveVacationExclusion,
  TCollectiveVacationFindManyByYearParams,
  TCollectiveVacationPlan,
  TCollectiveVacationPreviewData,
  TCollectiveVacationRemoveParams,
  TCollectiveVacationUpdateData
} from './types'
import {
  isOutdated,
  MAX_COLLECTIVE_VACATIONS,
  splitCollectiveVacation
} from './utils'

type TValidData = z.infer<typeof previewSchema>

// A saved one loses its type when the type is removed
type TPlanData = Omit<TValidData, 'vacationTypeId'> &
  Pick<CollectiveVacation, 'vacationTypeId'>

const DATE_FORMAT = 'YYYY-MM-DD'

const fieldError = (
  path: keyof TValidData,
  message: string,
  input: unknown
): z.ZodError =>
  new z.ZodError([{ code: 'custom', path: [path], message, input }])

const joinNames = (users: Pick<User, 'name'>[]): string =>
  new Intl.ListFormat('pt-BR').format(users.map(({ name }) => name))

const findOwned = async (params: {
  id: string
  companyId: string
}): Promise<TCollectiveVacationWithRelations> => {
  const collectiveVacation =
    await collectiveVacationRepository.findUnique(params)
  if (!collectiveVacation) {
    throw new NotFoundError({
      message: 'As férias coletivas não foram encontradas.',
      cause: `CollectiveVacation ${params.id} not found in company ${params.companyId}`
    })
  }
  return collectiveVacation
}

const assertTypes = async ({
  companyId,
  vacationTypeId,
  leaveTypeId
}: TPlanData): Promise<void> => {
  const types = await justificationTypeRepository.findManyByCompanyId(companyId)
  for (const [path, typeId] of [
    ['vacationTypeId', vacationTypeId],
    ['leaveTypeId', leaveTypeId]
  ] as const) {
    if (!typeId) continue
    const type = types.find(({ id }) => id === typeId)
    if (!type) {
      throw new NotFoundError({
        message: 'O tipo de justificativa não foi encontrado.',
        cause: `JustificationType ${typeId} not found in company ${companyId}`
      })
    }
    if (type.effect !== 'excuse') {
      throw fieldError(
        path,
        'Selecione um tipo que abona, sem descontar do banco de horas',
        typeId
      )
    }
  }
}

// Someone dismissed after the vacation keeps it when it is edited
const findUsers = async (
  { companyId, groupId }: TPlanData,
  saved: TCollectiveVacationWithRelations | null
): Promise<User[]> => {
  const savedUserIds = new Set(saved?.users.map(({ userId }) => userId))
  const companyUsers = await userRepository.findManyByCompanyId(companyId)
  const users = companyUsers.filter(
    (user) => !isInactiveUser(user) || savedUserIds.has(user.id)
  )
  if (!groupId) return users

  const [groups, members] = await Promise.all([
    userGroupRepository.findManyByCompanyId(companyId),
    userGroupRepository.findMembersByCompanyId(companyId)
  ])
  if (groups.every(({ id }) => id !== groupId)) {
    throw new NotFoundError({
      message: 'O grupo não foi encontrado.',
      cause: `UserGroup ${groupId} not found in company ${companyId}`
    })
  }
  const groupIds = getDescendantIds(groups, groupId).add(groupId)
  const memberIds = new Set(
    members
      .filter((member) => groupIds.has(member.groupId))
      .map(({ userId }) => userId)
  )
  return users.filter(({ id }) => memberIds.has(id))
}

const assertAdmissionDates = (users: User[]): void => {
  const withoutDate = users.filter(({ admissionDate }) => !admissionDate)
  if (withoutDate.length === 0) return
  throw new ValidationError({
    message: `Sem data de admissão: ${joinNames(withoutDate)}.`,
    action:
      'Informe a data de admissão em Funcionários para planejar as férias coletivas.',
    cause: `${withoutDate.length} users have no admission date`
  })
}

const assertStartNotBeforeHoliday = async ({
  companyId,
  startDate
}: TPlanData): Promise<void> => {
  const holidays = await holidayRepository.findManyByCompanyId(companyId)
  const blocked = findBlockedStart(startDate, {
    isHoliday: (date) => !!findHoliday(date, holidays),
    isDayOff: () => false
  })
  if (blocked) {
    throw fieldError(
      'startDate',
      `As férias não podem começar nos ${BLOCKED_DAYS_BEFORE_REST} dias antes de um feriado`,
      startDate
    )
  }
}

// CLT art. 139, § 1º, counted by employee, who may be reached by the company and by more than one group
const assertYearLimit = async (
  { id, startDate }: TPlanData,
  users: Pick<User, 'id' | 'name'>[]
): Promise<void> => {
  const year = startDate.slice(0, 4)
  const collectiveUsers =
    await vacationPlanRepository.findCollectiveUsersByUserIds(
      users.map((user) => user.id)
    )
  const overLimit = users.filter(
    (user) =>
      collectiveUsers.filter(
        ({ userId, collectiveVacation }) =>
          userId === user.id &&
          collectiveVacation.id !== id &&
          collectiveVacation.startDate.startsWith(year)
      ).length >= MAX_COLLECTIVE_VACATIONS
  )
  if (overLimit.length === 0) return
  throw fieldError(
    'startDate',
    `Cada funcionário tem até ${MAX_COLLECTIVE_VACATIONS} férias coletivas por ano. Já chegaram ao limite em ${year}: ${joinNames(overLimit)}`,
    startDate
  )
}

const findExclusions = async (
  { startDate, endDate }: TPlanData,
  users: User[],
  concessions: TConcessionAcquisitions[],
  saved: TCollectiveVacationWithRelations | null
): Promise<Map<string, TCollectiveVacationExclusion['reason']>> => {
  const userIds = users.map(({ id }) => id)
  const [vacations, justifications] = await Promise.all([
    vacationPlanRepository.findPeriodsByUserIds(userIds),
    justificationRepository.findManyInPeriodByUserIds({
      userIds,
      initialDate: startDate,
      finalDate: endDate
    })
  ])
  const savedJustificationIds = new Set([
    ...(saved?.periods ?? []).map(({ justificationId }) => justificationId),
    ...(saved?.users ?? []).map(
      ({ leaveJustificationId }) => leaveJustificationId
    )
  ])
  const findReason = (
    user: User
  ): TCollectiveVacationExclusion['reason'] | null => {
    if (dayjs(user.admissionDate).format(DATE_FORMAT) > startDate)
      return 'not-admitted'
    if (
      vacations.some(
        (vacation) =>
          vacation.userId === user.id &&
          (!saved || vacation.collectiveVacationId !== saved.id) &&
          overlaps(vacation, { startDate, endDate })
      )
    )
      return 'vacation'
    if (
      justifications.some(
        ({ id, userId }) => userId === user.id && !savedJustificationIds.has(id)
      )
    )
      return 'justification'
    return concessions.find(({ userId }) => userId === user.id)
      ?.breaksLaterVacation
      ? 'later-vacation'
      : null
  }
  return new Map(
    users.flatMap((user) => {
      const reason = findReason(user)
      return reason ? [[user.id, reason] as const] : []
    })
  )
}

const findUsersBeforeDayOff = async ({
  companyId,
  startDate
}: Pick<TValidData, 'companyId' | 'startDate'>): Promise<Set<string>> => {
  const companyDays = await shiftAssignmentModel.findCompanyDays({
    companyId,
    initialDate: startDate,
    finalDate: dayjs(startDate)
      .add(BLOCKED_DAYS_BEFORE_REST, 'day')
      .format(DATE_FORMAT)
  })
  return new Set(
    companyDays
      .filter(({ days }) =>
        findBlockedStart(startDate, {
          isHoliday: () => false,
          isDayOff: (date) =>
            days.some((day) => day.date === date && day.kind === 'off')
        })
      )
      .map(({ userId }) => userId)
  )
}

const plan = async (
  data: TPlanData,
  saved: TCollectiveVacationWithRelations | null
): Promise<TCollectiveVacationPlan> => {
  const { companyId, startDate, endDate, leaveTypeId } = data
  await assertTypes(data)
  await assertStartNotBeforeHoliday(data)
  const users = await findUsers(data, saved)
  assertAdmissionDates(users)

  const [concessions, usersBeforeDayOff] = await Promise.all([
    vacationPlanModel.findConcessionAcquisitions({
      companyId,
      users,
      startDate,
      ignoredCollectiveVacationId: saved?.id
    }),
    findUsersBeforeDayOff(data)
  ])
  const exclusions = await findExclusions(data, users, concessions, saved)
  const participants = users.filter(({ id }) => !exclusions.has(id))
  if (participants.length === 0) {
    throw new ValidationError({
      message: 'Nenhum funcionário pode entrar nessas férias coletivas.',
      action:
        'Confira o grupo, as datas e as férias e justificativas já registradas nelas.',
      cause: `No user to include, with ${exclusions.size} excluded`
    })
  }
  await assertYearLimit(data, participants)

  const userPlans = participants.map(({ id, name }) => {
    const { acquisitions, restarts } = concessions.find(
      ({ userId }) => userId === id
    )!
    const split = splitCollectiveVacation({ startDate, endDate }, acquisitions)
    const vacationDays = split.vacations.reduce(
      (sum, vacation) => sum + getVacationLength(vacation),
      0
    )
    return {
      ...split,
      user: { id, name },
      vacationDays,
      leaveDays: split.leave ? getVacationLength(split.leave) : 0,
      remainingDays:
        acquisitions.reduce(
          (sum, { remainingDays }) => sum + Math.max(remainingDays, 0),
          0
        ) - vacationDays,
      restarts,
      startsBeforeDayOff: usersBeforeDayOff.has(id)
    }
  })
  if (!leaveTypeId && userPlans.some(({ leave }) => leave)) {
    throw fieldError(
      'leaveTypeId',
      'Selecione o tipo da licença remunerada: há funcionários com menos dias de férias que as coletivas',
      leaveTypeId
    )
  }
  return {
    users: userPlans,
    excluded: users
      .filter(({ id }) => exclusions.has(id))
      .map(({ id, name }) => ({
        user: { id, name },
        reason: exclusions.get(id)!
      }))
  }
}

const withTypeNames = async (
  actor: TAuditActor,
  companyId: string
): Promise<TAuditBuild<TCollectiveVacationJustifications>> => {
  const types = await justificationTypeRepository.findManyByCompanyId(companyId)
  const names = new Map(types.map(({ id, name }) => [id, name]))
  const event = (
    action: 'create' | 'remove',
    justification: Justification
  ): TAuditEventInsert | null => {
    const typeName = names.get(justification.typeId) ?? ''
    return buildJustificationEvent({
      actor,
      companyId,
      action,
      typeName,
      ...(action === 'create'
        ? { after: justification }
        : { before: { justification, typeName } })
    })
  }
  return ({ created, removed }) => [
    ...removed.map((justification) => event('remove', justification)),
    ...created.map((justification) => event('create', justification))
  ]
}

const save = async (
  data: TValidData,
  saved: TCollectiveVacationWithRelations | null,
  actor: TAuditActor
): Promise<CollectiveVacation> => {
  const { users } = await plan(data, saved)
  return await collectiveVacationRepository.save(
    {
      ...data,
      users: users.map(({ user, restarts, vacations, leave }) => ({
        userId: user.id,
        restarts,
        vacations,
        leave: leave && { ...leave, typeId: data.leaveTypeId! }
      }))
    },
    await withTypeNames(actor, data.companyId)
  )
}

const findManyByYear = async (
  params: TCollectiveVacationFindManyByYearParams
): Promise<TCollectiveVacationWithRelations[]> => {
  const { companyId, year } = findManyByYearSchema.parse(params)
  return await collectiveVacationRepository.findManyInPeriod({
    companyId,
    initialDate: `${year}-01-01`,
    finalDate: `${year}-12-31`
  })
}

const checkOutdated = async (
  saved: TCollectiveVacationWithRelations
): Promise<boolean> => {
  try {
    return isOutdated(saved, await plan(saved, saved))
  } catch (error) {
    // A rule it no longer follows, such as a new holiday, also asks for a change
    if (error instanceof KnownError || error instanceof z.ZodError) return true
    throw error
  }
}

const findChecks = async (
  companyId: string
): Promise<TCollectiveVacationCheck[]> => {
  const id = z.uuidv4().parse(companyId)
  const today = wallClockNow().format(DATE_FORMAT)
  const collectiveVacations =
    await collectiveVacationRepository.findManyEndingFrom({
      companyId: id,
      date: today
    })
  if (collectiveVacations.length === 0) return []

  const users = await userRepository.findManyByCompanyId(id)
  return await Promise.all(
    collectiveVacations.map(async (saved) => {
      const [outdated, beforeDayOff] = await Promise.all([
        checkOutdated(saved),
        saved.startDate > today
          ? findUsersBeforeDayOff(saved)
          : new Set<string>()
      ])
      const savedUserIds = new Set(saved.users.map(({ userId }) => userId))
      return {
        id: saved.id,
        startDate: saved.startDate,
        endDate: saved.endDate,
        groupName: saved.group?.name ?? null,
        outdated,
        usersBeforeDayOff: users
          .filter(
            (user) =>
              savedUserIds.has(user.id) &&
              beforeDayOff.has(user.id) &&
              !isInactiveUser(user)
          )
          .map(({ id: userId, name }) => ({ id: userId, name }))
      }
    })
  )
}

const preview = async (
  data: TCollectiveVacationPreviewData
): Promise<TCollectiveVacationPlan> => {
  const validData = previewSchema.parse(data)
  const { id, companyId } = validData
  return await plan(validData, id ? await findOwned({ id, companyId }) : null)
}

const create = async (
  data: TCollectiveVacationCreateData,
  actor: TAuditActor
): Promise<CollectiveVacation> =>
  await save(createSchema.parse(data), null, actor)

const update = async (
  data: TCollectiveVacationUpdateData,
  actor: TAuditActor
): Promise<CollectiveVacation> => {
  const validData = updateSchema.parse(data)
  return await save(validData, await findOwned(validData), actor)
}

// A later collective vacation takes its days from the period this one started, so it goes first
const assertNoLaterCollectiveVacation = async ({
  id,
  startDate,
  users
}: TCollectiveVacationWithRelations): Promise<void> => {
  const collectiveUsers =
    await vacationPlanRepository.findCollectiveUsersByUserIds(
      users.filter(({ restarts }) => restarts).map(({ userId }) => userId)
    )
  const later = collectiveUsers.find(
    ({ collectiveVacation }) => collectiveVacation.startDate > startDate
  )
  if (!later) return
  throw new ValidationError({
    message:
      'Há férias coletivas posteriores para quem teve o período aquisitivo reiniciado por estas.',
    action: 'Remova antes as férias coletivas posteriores.',
    cause: `CollectiveVacation ${later.collectiveVacationId} follows ${id}`
  })
}

const remove = async (
  params: TCollectiveVacationRemoveParams,
  actor: TAuditActor
): Promise<void> => {
  const collectiveVacation = await findOwned(removeSchema.parse(params))
  await assertNoLaterCollectiveVacation(collectiveVacation)
  await collectiveVacationRepository.remove(
    collectiveVacation.id,
    await withTypeNames(actor, collectiveVacation.companyId)
  )
}

export const collectiveVacationModel = {
  findManyByYear,
  findChecks,
  preview,
  create,
  update,
  remove
}
