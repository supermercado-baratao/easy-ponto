import { z } from 'zod'

import type {
  Justification,
  TVacationPeriodWithJustification,
  User,
  VacationPeriod
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError, ValidationError } from '@/infra/errors'
import { yearSchema } from '@/models/holiday/schema'
import { findHoliday } from '@/models/holiday/utils'
import { journeyModel } from '@/models/journey/model'
import { isSalaryAbsence } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { justificationModel } from '@/models/justification/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isInactiveUser } from '@/models/user/utils'
import { holidayRepository } from '@/repositories/holiday-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { userRepository } from '@/repositories/user-repository'
import { vacationPlanRepository } from '@/repositories/vacation-plan-repository'

import {
  createSchema,
  findManyByYearSchema,
  registerJustificationSchema,
  removeSchema,
  setSaleSchema,
  updateSchema
} from './schema'
import type {
  TAcquisitionPeriod,
  TLeave,
  TVacationAcquisition,
  TVacationDeadline,
  TVacationPeriodCreateData,
  TVacationPeriodRemoveParams,
  TVacationPeriodUpdateData,
  TVacationPlanFindManyByYearParams,
  TVacationPlanRow,
  TVacationRegisterJustificationData,
  TVacationSaleSetData
} from './types'
import {
  BLOCKED_DAYS_BEFORE_REST,
  findAcquisitionPeriodByStart,
  findAcquisitionPeriods,
  findBlockedStart,
  findSplitError,
  getEntitledDays,
  getSoldDays,
  getVacationLength,
  overlaps,
  VACATION_DEADLINE_WARNING_DAYS
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const today = (): string => wallClockNow().format(DATE_FORMAT)

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const getAdmissionDate = ({
  admissionDate
}: Pick<User, 'admissionDate'>): string | null =>
  admissionDate ? dayjs(admissionDate).format(DATE_FORMAT) : null

const findUser = async (userId: string, companyId: string): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return user
}

const findPeriod = async (params: {
  id: string
  companyId: string
}): Promise<VacationPeriod> => {
  const period = await vacationPlanRepository.findUniquePeriod(params)
  if (!period) {
    throw new NotFoundError({
      message: 'As férias não foram encontradas.',
      cause: `VacationPeriod ${params.id} not found in company ${params.companyId}`
    })
  }
  return period
}

const assertNotRegistered = (period: VacationPeriod): void => {
  if (period.justificationId) {
    throw new ValidationError({
      message: 'Essas férias já foram registradas.',
      action:
        'Remova a justificativa das férias nos registros de ponto para mudá-las.',
      cause: `VacationPeriod ${period.id} is registered`
    })
  }
}

// A registered vacation is a whole-day justification too, but never a leave
const loadLeaves = async (
  userIds: string[]
): Promise<Map<string, TLeave[]>> => {
  const [justifications, vacations] = await Promise.all([
    justificationRepository.findWholeDaysByUserIds(userIds),
    vacationPlanRepository.findPeriodsByUserIds(userIds)
  ])
  const vacationIds = new Set(
    vacations.map(({ justificationId }) => justificationId)
  )
  return Map.groupBy(
    justifications
      .filter(({ id }) => !vacationIds.has(id))
      .map(({ userId, startDate, endDate, type }) => ({
        userId,
        startDate,
        endDate,
        vacationEffect: type.vacationEffect
      })),
    ({ userId }) => userId
  )
}

const findAcquisitionPeriod = async (
  user: User,
  acquisitionStart: string
): Promise<TAcquisitionPeriod> => {
  const admissionDate = getAdmissionDate(user)
  if (!admissionDate) {
    throw new ValidationError({
      message: 'O funcionário não tem data de admissão.',
      action:
        'Informe a data de admissão em Funcionários para planejar as férias.',
      cause: `User ${user.id} has no admission date`
    })
  }
  const leaves = await loadLeaves([user.id])
  const period = findAcquisitionPeriodByStart(
    admissionDate,
    leaves.get(user.id) ?? [],
    acquisitionStart
  )
  if (!period) {
    throw new NotFoundError({
      message: 'O período aquisitivo não foi encontrado.',
      action:
        'Atualize a página: a data de admissão ou os afastamentos do funcionário podem ter mudado.',
      cause: `${acquisitionStart} is not an acquisition period of user ${user.id}`
    })
  }
  return period
}

// The absences are the days of the journey, so they are calculated together for every employee
const countAbsences = async (
  companyId: string,
  entries: { user: User; period: TAcquisitionPeriod }[]
): Promise<Map<string, number>> => {
  const counts = new Map<string, number>()
  const finalDate = today()
  const started = entries.filter(({ period }) => period.start <= finalDate)
  if (started.length === 0) return counts

  const users = new Map(started.map(({ user }) => [user.id, user]))
    .values()
    .toArray()
  const initialDate = started
    .map(({ period }) => period.start)
    .toSorted((a, b) => a.localeCompare(b))[0]
  const lastEnd = started
    .map(({ period }) => period.end)
    .toSorted((a, b) => a.localeCompare(b))
    .at(-1)!
  const [rules, regimeVersions] = await Promise.all([
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const companyDays = await journeyModel.findCompanyDays({
    companyId,
    users,
    period: {
      initialDate,
      finalDate: [lastEnd, finalDate].toSorted((a, b) => a.localeCompare(b))[0]
    },
    rules,
    regimeVersions
  })
  for (const { user, period } of started) {
    const days = companyDays.find(({ userId }) => userId === user.id)?.days
    counts.set(
      `${user.id}:${period.start}`,
      (days ?? []).filter(
        ({ date, journey }) =>
          date >= period.start && date <= period.end && isSalaryAbsence(journey)
      ).length
    )
  }
  return counts
}

const summarizeAcquisitions = async (
  companyId: string,
  entries: { user: User; period: TAcquisitionPeriod }[]
): Promise<Map<string, TVacationAcquisition>> => {
  const userIds = [...new Set(entries.map(({ user }) => user.id))]
  const [absences, vacations, sales] = await Promise.all([
    countAbsences(companyId, entries),
    vacationPlanRepository.findPeriodsByUserIds(userIds),
    vacationPlanRepository.findSalesByUserIds(userIds)
  ])
  return new Map(
    entries.map(({ user, period }) => {
      const key = `${user.id}:${period.start}`
      const entitledDays = period.loss
        ? 0
        : getEntitledDays(absences.get(key) ?? 0)
      const sold = sales.some(
        (sale) =>
          sale.userId === user.id && sale.acquisitionStart === period.start
      )
      const soldDays = sold ? getSoldDays(entitledDays) : 0
      const acquisitionVacations = vacations.filter(
        (vacation) =>
          vacation.userId === user.id &&
          vacation.acquisitionStart === period.start
      )
      const plannedDays = acquisitionVacations.reduce(
        (sum, vacation) => sum + getVacationLength(vacation),
        0
      )
      const vacationDays = entitledDays - soldDays
      return [
        key,
        {
          ...period,
          absences: absences.get(key) ?? 0,
          entitledDays,
          sold,
          soldDays,
          vacationDays,
          plannedDays,
          remainingDays: vacationDays - plannedDays,
          vacations: acquisitionVacations
        }
      ]
    })
  )
}

const resolveYear = (year?: string): number =>
  yearSchema.safeParse(year).data ?? wallClockNow().year()

const findManyByYear = async (
  params: TVacationPlanFindManyByYearParams
): Promise<TVacationPlanRow[]> => {
  const { companyId, year } = findManyByYearSchema.parse(params)
  const users = await userRepository.findManyByCompanyId(companyId)
  const yearPeriod = {
    initialDate: `${year}-01-01`,
    finalDate: `${year}-12-31`
  }
  const userIds = users.map(({ id }) => id)
  const [vacations, leaves] = await Promise.all([
    vacationPlanRepository.findPeriodsByUserIds(userIds),
    loadLeaves(userIds)
  ])
  const takenInYear = (user: User): TVacationPeriodWithJustification[] =>
    vacations.filter(
      (vacation) =>
        vacation.userId === user.id &&
        overlaps(vacation, {
          startDate: yearPeriod.initialDate,
          endDate: yearPeriod.finalDate
        })
    )

  // A vacation taken after its deadline also brings its acquisition period to the year
  const entries = users.flatMap((user) => {
    const admissionDate = getAdmissionDate(user)
    if (!admissionDate) return []
    const userLeaves = leaves.get(user.id) ?? []
    const periods = findAcquisitionPeriods(
      admissionDate,
      userLeaves,
      yearPeriod
    )
    for (const { acquisitionStart } of takenInYear(user)) {
      const period = findAcquisitionPeriodByStart(
        admissionDate,
        userLeaves,
        acquisitionStart
      )
      if (period && periods.every(({ start }) => start !== period.start))
        periods.push(period)
    }
    return periods
      .toSorted((a, b) => a.start.localeCompare(b.start))
      .map((period) => ({ user, period }))
  })
  const acquisitions = await summarizeAcquisitions(companyId, entries)

  return users
    .filter((user) => !isInactiveUser(user) || takenInYear(user).length > 0)
    .map((user) => ({
      user,
      acquisitions: getAdmissionDate(user)
        ? entries
            .filter((entry) => entry.user.id === user.id)
            .map(({ period }) =>
              acquisitions.get(`${user.id}:${period.start}`)!
            )
        : null,
      unmatchedVacations: takenInYear(user).filter(
        ({ acquisitionStart }) =>
          !acquisitions.has(`${user.id}:${acquisitionStart}`)
      )
    }))
}

const findDeadlines = async (
  companyId: string
): Promise<TVacationDeadline[]> => {
  const id = z.uuidv4().parse(companyId)
  const date = today()
  const warningDate = dayjs(date)
    .add(VACATION_DEADLINE_WARNING_DAYS, 'day')
    .format(DATE_FORMAT)
  const users = await userRepository.findManyByCompanyId(id)
  const leaves = await loadLeaves(users.map((user) => user.id))
  const entries = users
    .filter((user) => !isInactiveUser(user))
    .flatMap((user) => {
      const admissionDate = getAdmissionDate(user)
      if (!admissionDate) return []
      return findAcquisitionPeriods(admissionDate, leaves.get(user.id) ?? [], {
        initialDate: date,
        finalDate: date
      })
        .filter(({ concessionEnd }) => concessionEnd <= warningDate)
        .map((period) => ({ user, period }))
    })
  const acquisitions = await summarizeAcquisitions(id, entries)
  return entries
    .map(({ user, period }) => ({
      user: { id: user.id, name: user.name },
      acquisitionStart: period.start,
      concessionEnd: period.concessionEnd,
      remainingDays: acquisitions.get(`${user.id}:${period.start}`)!
        .remainingDays
    }))
    .filter(({ remainingDays }) => remainingDays > 0)
}

const throwFieldError = (
  path: 'startDate' | 'endDate',
  message: string,
  input: string
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

const validatePeriod = async ({
  companyId,
  user,
  acquisitionStart,
  startDate,
  endDate,
  id
}: {
  companyId: string
  user: User
  acquisitionStart: string
  startDate: string
  endDate: string
  id?: string
}): Promise<void> => {
  const period = await findAcquisitionPeriod(user, acquisitionStart)
  if (startDate < period.concessionStart) {
    throwFieldError(
      'startDate',
      `As férias começam depois do período aquisitivo, a partir de ${formatDate(period.concessionStart)}`,
      startDate
    )
  }

  const blockedFinalDate = dayjs(startDate)
    .add(BLOCKED_DAYS_BEFORE_REST, 'day')
    .format(DATE_FORMAT)
  const [holidays, shiftDays, acquisitions] = await Promise.all([
    holidayRepository.findManyByCompanyId(companyId),
    shiftAssignmentModel.findUserDays({
      companyId,
      userId: user.id,
      initialDate: startDate,
      finalDate: blockedFinalDate
    }),
    summarizeAcquisitions(companyId, [{ user, period }])
  ])
  const blocked = findBlockedStart(startDate, {
    isHoliday: (date) => !!findHoliday(date, holidays),
    isDayOff: (date) =>
      shiftDays.some((day) => day.date === date && day.kind === 'off')
  })
  if (blocked) {
    throwFieldError(
      'startDate',
      `As férias não podem começar nos ${BLOCKED_DAYS_BEFORE_REST} dias antes de ${blocked === 'holiday' ? 'um feriado' : 'uma folga da escala'}`,
      startDate
    )
  }

  const userVacations = await vacationPlanRepository.findPeriodsByUserIds([
    user.id
  ])
  if (
    userVacations.some(
      (vacation) =>
        vacation.id !== id && overlaps(vacation, { startDate, endDate })
    )
  ) {
    throwFieldError(
      'endDate',
      'Essas datas coincidem com outras férias do funcionário',
      endDate
    )
  }

  const acquisition = acquisitions.get(`${user.id}:${period.start}`)!
  const splitError = findSplitError(
    [
      ...acquisition.vacations
        .filter((vacation) => vacation.id !== id)
        .map((vacation) => getVacationLength(vacation)),
      getVacationLength({ startDate, endDate })
    ],
    acquisition.vacationDays
  )
  if (splitError) throwFieldError('endDate', splitError, endDate)
}

const create = async (
  data: TVacationPeriodCreateData
): Promise<VacationPeriod> => {
  const { companyId, userId, acquisitionStart, startDate, endDate } =
    createSchema.parse(data)
  const user = await findUser(userId, companyId)
  await validatePeriod({
    companyId,
    user,
    acquisitionStart,
    startDate,
    endDate
  })
  return await vacationPlanRepository.createPeriod({
    userId,
    acquisitionStart,
    startDate,
    endDate,
    justificationId: null
  })
}

const update = async (
  data: TVacationPeriodUpdateData
): Promise<VacationPeriod | null> => {
  const { companyId, id, startDate, endDate } = updateSchema.parse(data)
  const period = await findPeriod({ id, companyId })
  assertNotRegistered(period)
  const user = await findUser(period.userId, companyId)
  await validatePeriod({
    companyId,
    user,
    acquisitionStart: period.acquisitionStart,
    startDate,
    endDate,
    id
  })
  return await vacationPlanRepository.updatePeriod({ id, startDate, endDate })
}

const remove = async (
  params: TVacationPeriodRemoveParams
): Promise<VacationPeriod | null> => {
  const { companyId, id } = removeSchema.parse(params)
  const period = await findPeriod({ id, companyId })
  assertNotRegistered(period)
  return await vacationPlanRepository.removePeriod(id)
}

const setSale = async (data: TVacationSaleSetData): Promise<void> => {
  const { companyId, userId, acquisitionStart, sold } =
    setSaleSchema.parse(data)
  const user = await findUser(userId, companyId)
  const period = await findAcquisitionPeriod(user, acquisitionStart)
  if (sold) {
    const acquisitions = await summarizeAcquisitions(companyId, [
      { user, period }
    ])
    const { vacations, entitledDays } = acquisitions.get(
      `${user.id}:${period.start}`
    )!
    const splitError = findSplitError(
      vacations.map((vacation) => getVacationLength(vacation)),
      entitledDays - getSoldDays(entitledDays)
    )
    if (splitError) {
      throw new ValidationError({
        message: `Com a venda de 1/3, as férias planejadas não seguem as regras: ${splitError.charAt(0).toLowerCase()}${splitError.slice(1)}.`,
        action: 'Mude ou remova as férias planejadas antes de vender 1/3.',
        cause: `The vacation of user ${userId} from ${acquisitionStart} doesn't fit the days left by the sale`
      })
    }
  }
  await vacationPlanRepository.setSale({ userId, acquisitionStart, sold })
}

const registerJustification = async (
  data: TVacationRegisterJustificationData
): Promise<Justification> => {
  const { companyId, id, typeId, note } =
    registerJustificationSchema.parse(data)
  const period = await findPeriod({ id, companyId })
  if (period.justificationId) {
    throw new ValidationError({
      message: 'Essas férias já foram registradas.',
      action: 'Atualize a página para ver a justificativa das férias.',
      cause: `VacationPeriod ${id} is already registered`
    })
  }

  const acquisition = await findAcquisitionPeriod(
    await findUser(period.userId, companyId),
    period.acquisitionStart
  )
  if (acquisition.loss) {
    throw new ValidationError({
      message: 'O funcionário perdeu as férias desse período aquisitivo.',
      action: 'Remova essas férias e planeje as do novo período.',
      cause: `VacationPeriod ${id} belongs to a lost acquisition period`
    })
  }

  const justification = await justificationModel.create({
    companyId,
    userId: period.userId,
    typeId,
    startDate: period.startDate,
    endDate: period.endDate,
    startTime: '',
    endTime: '',
    note
  })
  await vacationPlanRepository.updatePeriod({
    id,
    justificationId: justification.id
  })
  return justification
}

export const vacationPlanModel = {
  resolveYear,
  findManyByYear,
  findDeadlines,
  create,
  update,
  remove,
  setSale,
  registerJustification
}
