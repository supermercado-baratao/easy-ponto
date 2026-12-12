import { z } from 'zod'

import type {
  Justification,
  TVacationPeriodWithJustification,
  User,
  VacationPeriod
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError, ValidationError } from '@/infra/errors'
import type { TAuditActor } from '@/models/audit-event/utils'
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
import { userEmploymentRepository } from '@/repositories/user-employment-repository'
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
  TConcessionAcquisitions,
  TLeave,
  TVacationAcquisition,
  TVacationDeadline,
  TVacationHistory,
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
  getAcquisitionPeriods,
  getEntitledDays,
  getProportionalDays,
  getSoldDays,
  getTwelfths,
  getVacationLength,
  isInFirstYear,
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

const assertNotCollective = (period: VacationPeriod): void => {
  if (period.collectiveVacationId) {
    throw new ValidationError({
      message: 'Essas férias fazem parte de férias coletivas.',
      action: 'Edite ou remova as férias coletivas para mudá-las.',
      cause: `VacationPeriod ${period.id} belongs to a collective vacation`
    })
  }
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

// A registered vacation is a whole-day justification too, but never a leave. A collective vacation being planned
// again is left out, since saving it replaces what it created
const loadHistories = async (
  userIds: string[],
  ignoredCollectiveVacationId?: string
): Promise<Map<string, TVacationHistory>> => {
  const [justifications, vacations, collectiveUsers, employments] =
    await Promise.all([
      justificationRepository.findWholeDaysByUserIds(userIds),
      vacationPlanRepository.findPeriodsByUserIds(userIds),
      vacationPlanRepository.findCollectiveUsersByUserIds(userIds),
      userEmploymentRepository.findManyByUserIds(userIds)
    ])
  const vacationIds = new Set([
    ...vacations.map(({ justificationId }) => justificationId),
    ...collectiveUsers
      .filter(
        ({ collectiveVacationId }) =>
          collectiveVacationId === ignoredCollectiveVacationId
      )
      .map(({ leaveJustificationId }) => leaveJustificationId)
  ])
  const leaves: Map<string, TLeave[]> = Map.groupBy(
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
  return new Map(
    userIds.map((userId) => [
      userId,
      {
        leaves: leaves.get(userId) ?? [],
        restarts: collectiveUsers
          .filter(
            (item) =>
              item.userId === userId &&
              item.restarts &&
              item.collectiveVacationId !== ignoredCollectiveVacationId
          )
          .map(({ collectiveVacation }) => collectiveVacation.startDate),
        employments: employments
          .filter((employment) => employment.userId === userId)
          .map(({ admissionDate, dismissalDate }) => ({
            admissionDate,
            dismissalDate
          }))
      }
    ])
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
  const histories = await loadHistories([user.id])
  const period = findAcquisitionPeriodByStart(
    admissionDate,
    histories.get(user.id)!,
    acquisitionStart
  )
  if (!period) {
    throw new NotFoundError({
      message: 'O período aquisitivo não foi encontrado.',
      action:
        'Atualize a página: a data de admissão, os afastamentos ou as férias coletivas do funcionário podem ter mudado.',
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
  const [rules, regimeVersions, employments] = await Promise.all([
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId),
    userEmploymentRepository.findManyByUserIds(users.map(({ id }) => id))
  ])
  // The days between two contracts of a period that continued are no absence (#182)
  const isBetweenContracts = (user: User, date: string): boolean => {
    const userEmployments = employments.filter(
      ({ userId }) => userId === user.id
    )
    return userEmployments.some(
      ({ dismissalDate }, position) =>
        dismissalDate < date &&
        date <
          (userEmployments[position + 1]?.admissionDate ??
            getAdmissionDate(user) ??
            date)
    )
  }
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
          date >= period.start &&
          date <= period.end &&
          isSalaryAbsence(journey) &&
          !isBetweenContracts(user, date)
      ).length
    )
  }
  return counts
}

const summarizeAcquisitions = async (
  companyId: string,
  entries: { user: User; period: TAcquisitionPeriod }[],
  ignoredCollectiveVacationId?: string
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
      const yearDays = period.loss ? 0 : getEntitledDays(absences.get(key) ?? 0)
      const entitledDays =
        period.twelfths === null
          ? yearDays
          : getProportionalDays(yearDays, period.twelfths)
      const sold = sales.some(
        (sale) =>
          sale.userId === user.id && sale.acquisitionStart === period.start
      )
      const soldDays = sold ? getSoldDays(entitledDays) : 0
      const acquisitionVacations = vacations.filter(
        (vacation) =>
          vacation.userId === user.id &&
          vacation.acquisitionStart === period.start &&
          (!ignoredCollectiveVacationId ||
            vacation.collectiveVacationId !== ignoredCollectiveVacationId)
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
          // The termination paid the days left, so none is left to plan
          remainingDays: period.settledOn ? 0 : vacationDays - plannedDays,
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
  const [vacations, histories] = await Promise.all([
    vacationPlanRepository.findPeriodsByUserIds(userIds),
    loadHistories(userIds)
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
    const history = histories.get(user.id)!
    const periods = findAcquisitionPeriods(admissionDate, history, yearPeriod)
    for (const { acquisitionStart } of takenInYear(user)) {
      const period = findAcquisitionPeriodByStart(
        admissionDate,
        history,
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
  const histories = await loadHistories(users.map((user) => user.id))
  const entries = users
    .filter((user) => !isInactiveUser(user))
    .flatMap((user) => {
      const admissionDate = getAdmissionDate(user)
      if (!admissionDate) return []
      return findAcquisitionPeriods(admissionDate, histories.get(user.id)!, {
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

// What each employee may take in a collective vacation started on the date. In the first year of the contract, it
// starts a new acquisition period, unless the one in progress has no twelfth to take (CLT art. 140, #166)
const findConcessionAcquisitions = async ({
  companyId,
  users,
  startDate,
  ignoredCollectiveVacationId
}: {
  companyId: string
  users: User[]
  startDate: string
  ignoredCollectiveVacationId?: string
}): Promise<TConcessionAcquisitions[]> => {
  const userIds = users.map(({ id }) => id)
  const [histories, vacations] = await Promise.all([
    loadHistories(userIds, ignoredCollectiveVacationId),
    vacationPlanRepository.findPeriodsByUserIds(userIds)
  ])
  const laterVacations = vacations.filter(
    (vacation) =>
      vacation.startDate > startDate &&
      (!ignoredCollectiveVacationId ||
        vacation.collectiveVacationId !== ignoredCollectiveVacationId)
  )
  const userPeriods = users.map((user) => {
    const admissionDate = getAdmissionDate(user)
    if (!admissionDate)
      return { user, periods: [], restarts: false, hasUnmatched: false }
    const history = histories.get(user.id)!
    const current = getAcquisitionPeriods(admissionDate, history, startDate).at(
      -1
    )
    const restarts =
      !!current &&
      !current.loss &&
      isInFirstYear(admissionDate, startDate) &&
      getTwelfths(current.start, startDate) > 0
    const newHistory = restarts
      ? { ...history, restarts: [...history.restarts, startDate] }
      : history
    return {
      user,
      restarts,
      hasUnmatched: laterVacations.some(
        ({ userId, acquisitionStart }) =>
          userId === user.id &&
          !findAcquisitionPeriodByStart(
            admissionDate,
            newHistory,
            acquisitionStart
          )
      ),
      periods: findAcquisitionPeriods(admissionDate, newHistory, {
        initialDate: startDate,
        finalDate: startDate
      }).filter(
        ({ concessionStart, loss, settledOn }) =>
          !loss && !settledOn && concessionStart <= startDate
      )
    }
  })
  const acquisitions = await summarizeAcquisitions(
    companyId,
    userPeriods.flatMap(({ user, periods }) =>
      periods.map((period) => ({ user, period }))
    ),
    ignoredCollectiveVacationId
  )
  return userPeriods.map(({ user, periods, restarts, hasUnmatched }) => {
    const userAcquisitions = periods.map(({ start }) =>
      acquisitions.get(`${user.id}:${start}`)!
    )
    return {
      userId: user.id,
      restarts,
      breaksLaterVacation:
        restarts &&
        (hasUnmatched ||
          userAcquisitions.some(({ remainingDays }) => remainingDays < 0)),
      acquisitions: userAcquisitions
    }
  })
}

const throwFieldError = (
  path: 'startDate' | 'endDate',
  message: string,
  input: string
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

const getLengths = (
  vacations: VacationPeriod[]
): { individual: number[]; collective: number[] } => ({
  individual: vacations
    .filter(({ collectiveVacationId }) => !collectiveVacationId)
    .map((vacation) => getVacationLength(vacation)),
  collective: vacations
    .filter(({ collectiveVacationId }) => collectiveVacationId)
    .map((vacation) => getVacationLength(vacation))
})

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
  if (period.settledOn) {
    throwFieldError(
      'startDate',
      `O período aquisitivo foi quitado na rescisão de ${formatDate(period.settledOn)}`,
      startDate
    )
  }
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
  const { individual, collective } = getLengths(
    acquisition.vacations.filter((vacation) => vacation.id !== id)
  )
  const splitError = findSplitError(
    [...individual, getVacationLength({ startDate, endDate })],
    acquisition.vacationDays,
    collective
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
    justificationId: null,
    collectiveVacationId: null
  })
}

const update = async (
  data: TVacationPeriodUpdateData
): Promise<VacationPeriod | null> => {
  const { companyId, id, startDate, endDate } = updateSchema.parse(data)
  const period = await findPeriod({ id, companyId })
  assertNotCollective(period)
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
  assertNotCollective(period)
  assertNotRegistered(period)
  return await vacationPlanRepository.removePeriod(id)
}

const setSale = async (data: TVacationSaleSetData): Promise<void> => {
  const { companyId, userId, acquisitionStart, sold } =
    setSaleSchema.parse(data)
  const user = await findUser(userId, companyId)
  const period = await findAcquisitionPeriod(user, acquisitionStart)
  if (period.settledOn) {
    throw new ValidationError({
      message: `O período aquisitivo foi quitado na rescisão de ${formatDate(period.settledOn)}.`,
      action: 'Venda 1/3 das férias de um período do vínculo atual.',
      cause: `The acquisition period of user ${userId} from ${acquisitionStart} was settled`
    })
  }
  if (sold) {
    const acquisitions = await summarizeAcquisitions(companyId, [
      { user, period }
    ])
    const { vacations, entitledDays } = acquisitions.get(
      `${user.id}:${period.start}`
    )!
    const { individual, collective } = getLengths(vacations)
    const splitError = findSplitError(
      individual,
      entitledDays - getSoldDays(entitledDays),
      collective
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
  data: TVacationRegisterJustificationData,
  actor: TAuditActor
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

  const justification = await justificationModel.create(
    {
      companyId,
      userId: period.userId,
      typeId,
      startDate: period.startDate,
      endDate: period.endDate,
      startTime: '',
      endTime: '',
      note
    },
    actor
  )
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
  findConcessionAcquisitions,
  create,
  update,
  remove,
  setSale,
  registerJustification
}
