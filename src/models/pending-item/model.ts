import { dayjs, wallClockNow } from '@/infra/dayjs'
import { absenceModel } from '@/models/absence/model'
import { collectiveVacationModel } from '@/models/collective-vacation/model'
import { companyModel } from '@/models/company/model'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TEmployeeRequestType } from '@/models/employee-request/utils'
import { findHoliday } from '@/models/holiday/utils'
import { hoursBankModel } from '@/models/hours-bank/model'
import { getNextStartDate } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { isOddPunchDay, SCHEDULE_AGENDA_DAYS } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { restRestrictionModel } from '@/models/rest-restriction/model'
import { restRuleModel } from '@/models/rest-rule/model'
import {
  getRestPlanningFinalDate,
  toRestRuleInput
} from '@/models/rest-rule/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { isInactiveUser, isUntracked } from '@/models/user/utils'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import { holidayRepository } from '@/repositories/holiday-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { pendingItemRepository } from '@/repositories/pending-item-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userRepository } from '@/repositories/user-repository'

import { PendingItemNotFoundError } from './errors'
import { dismissSchema, findManyByCompanyIdSchema, keySchema } from './schema'
import type {
  TDismissedPendingItem,
  TPendingItem,
  TPendingItemContext,
  TPendingItemDismissData,
  TPendingItemFindManyParams,
  TPendingItemKey,
  TPendingItems
} from './types'
import {
  detectPendingItems,
  isDismissible,
  isEditOnly,
  PUNCH_ALERT_DAYS
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const MONTH_FORMAT = 'YYYY-MM'

// The Sunday rest needs the weeks of the longest interval of the regime before today and the month
// average needs the whole month, so a break that ends today is found
const loadPlannedDays = async (
  companyId: string,
  today: string,
  finalDate: string
): Promise<TPendingItemContext['plannedDays']> => {
  const versions = await journeyRegimeModel.findManyByCompanyId(companyId)
  const weeks = Math.max(
    1,
    ...versions.flatMap(({ sundayRestInterval, womenSundayRestInterval }) => [
      sundayRestInterval,
      womenSundayRestInterval
    ])
  )
  const months: string[] = []
  for (
    let month = dayjs(today).subtract(weeks, 'week').startOf('month');
    month.format(DATE_FORMAT) <= finalDate;
    month = month.add(1, 'month')
  ) {
    months.push(month.format(MONTH_FORMAT))
  }
  const plan = await restRuleModel.planMonths({ companyId, months })
  const daysByUser = new Map<string, TResolvedDay[]>()
  for (const { users } of plan.months) {
    for (const { userId, days } of users) {
      daysByUser.set(userId, [...(daysByUser.get(userId) ?? []), ...days])
    }
  }
  return daysByUser
    .entries()
    .map(([userId, days]) => ({ userId, days }))
    .toArray()
}

// The odd punches reach back to the start of the open hours bank period, so none reaches the closing
// untreated (#216)
const loadPunchDays = async (
  companyId: string,
  today: string
): Promise<Pick<TPendingItemContext, 'punchAlerts' | 'oddPunchDays'>> => {
  const [savedUsers, rules, regimeVersions] = await Promise.all([
    userRepository.findManyByCompanyId(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const alertStart = dayjs(today)
    .subtract(PUNCH_ALERT_DAYS, 'day')
    .format(DATE_FORMAT)
  const bankStart = getNextStartDate(lastClosing) ?? alertStart
  const companyDays = await journeyModel.findCompanyDays({
    companyId,
    users: savedUsers.filter((user) => !isInactiveUser(user)),
    period: {
      initialDate: [bankStart, alertStart].toSorted((a, b) =>
        a.localeCompare(b)
      )[0],
      finalDate: dayjs(today).subtract(1, 'day').format(DATE_FORMAT)
    },
    rules,
    regimeVersions
  })
  return {
    punchAlerts: companyDays.flatMap(({ userId, days }) =>
      days
        .filter(
          ({ date, journey }) => date >= alertStart && journey.alerts.length > 0
        )
        .map(({ date, journey }) => ({ userId, date, alerts: journey.alerts }))
    ),
    oddPunchDays: companyDays.flatMap(({ userId, days }) =>
      days
        .filter(
          ({ date, journey }) => date >= bankStart && isOddPunchDay(journey)
        )
        .map(({ date, punchRecords }) => ({
          userId,
          date,
          punches: punchRecords.length
        }))
    )
  }
}

const loadContext = async (companyId: string): Promise<TPendingItemContext> => {
  const today = wallClockNow().format(DATE_FORMAT)
  const plannedFinalDate = getRestPlanningFinalDate(today)
  const [
    company,
    { journeyRules, overtimeBands },
    users,
    shiftDays,
    restRules,
    holidays,
    restDays,
    restRestrictions,
    lastPunchDatetimes,
    shiftPatterns,
    regimeVersions,
    restAbsences,
    plannedDays,
    punchDays,
    vacationDeadlines,
    collectiveVacations,
    outdatedTerminations,
    synchronization,
    employeeRequests,
    timeSheetSignatures
  ] = await Promise.all([
    companyModel.findUniqueById(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    userRepository.findManyByCompanyId(companyId),
    shiftAssignmentModel.findCompanyDays({
      companyId,
      initialDate: dayjs(today).subtract(1, 'day').format(DATE_FORMAT),
      finalDate: dayjs(today)
        .add(SCHEDULE_AGENDA_DAYS - 1, 'day')
        .format(DATE_FORMAT)
    }),
    restRuleModel.findManyByCompanyId(companyId),
    holidayRepository.findManyByCompanyId(companyId),
    shiftAssignmentModel.findCompanyDays({
      companyId,
      initialDate: today,
      finalDate: plannedFinalDate
    }),
    restRestrictionModel.findInputsByCompanyId(companyId),
    punchRecordRepository.findLastDatetimesByCompanyId(companyId),
    shiftPatternModel.findManyByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId),
    absenceModel.findCompanyRestAbsences(companyId),
    loadPlannedDays(companyId, today, plannedFinalDate),
    loadPunchDays(companyId, today),
    vacationPlanModel.findDeadlines(companyId),
    collectiveVacationModel.findChecks(companyId),
    hoursBankModel.findOutdatedTerminations(companyId),
    synchronizationModel.findStatus(companyId),
    employeeRequestModel.findManyByCompany({ companyId, status: 'pending' }),
    timeSheetSignatureModel.findOpen({ companyId })
  ])
  return {
    today,
    company,
    synchronization: company.deviceCredentials && {
      lastSucceededAt: synchronization.lastSucceededAt,
      since: company.deviceCredentials.createdAt,
      now: new Date(),
      pendingSerialNumber: company.deviceCredentials.pendingSerialNumber
    },
    overtimeBands,
    users: users
      .filter((user) => !isInactiveUser(user) && !isUntracked(user))
      .map(({ id, name }) => ({ id, name })),
    contracts: new Map(
      users.map(
        ({
          id,
          contractType,
          contractVariant,
          contractWeeklyMinutes,
          birthDate
        }) => [
          id,
          { contractType, contractVariant, contractWeeklyMinutes, birthDate }
        ]
      )
    ),
    allUsers: users.map(({ id, name, pis, status, onDevice }) => ({
      id,
      name,
      pis,
      status,
      onDevice
    })),
    lastPunchDates: new Map(
      lastPunchDatetimes.flatMap(({ pis, datetime }) =>
        datetime ? [[pis, dayjs(datetime).format(DATE_FORMAT)] as const] : []
      )
    ),
    shiftDays,
    limits: journeyRules,
    restRules: restRules.map((rule) => toRestRuleInput(rule)),
    restDays,
    restRestrictions,
    plannedDays,
    plannedFinalDate,
    femaleUserIds: new Set(
      users.filter(({ sex }) => sex === 'female').map(({ id }) => id)
    ),
    shiftPatterns,
    regimeVersions,
    restAbsences,
    vacationDeadlines,
    collectiveVacations,
    outdatedTerminations: outdatedTerminations.map(
      ({ user: { id, name }, termination: { startDate, endDate } }) => ({
        user: { id, name },
        startDate,
        endDate
      })
    ),
    ...punchDays,
    employeeRequests: employeeRequests
      .toReversed()
      .map(
        ({
          id,
          user,
          type,
          startDate,
          endDate,
          newRestDate,
          time,
          justificationType
        }) => ({
          id,
          user: { id: user.id, name: user.name },
          requestType: type as TEmployeeRequestType,
          startDate,
          endDate,
          newRestDate,
          time,
          justificationTypeName: justificationType?.name ?? null
        })
      ),
    timeSheetSignatures,
    isHoliday: (date) => !!findHoliday(date, holidays),
    getHolidayName: (date) => findHoliday(date, holidays)?.name ?? null
  }
}

const findManyByCompanyId = async (
  params: TPendingItemFindManyParams
): Promise<TPendingItems> => {
  const { companyId, canEdit } = findManyByCompanyIdSchema.parse(params)
  const [context, dismissals] = await Promise.all([
    loadContext(companyId),
    pendingItemRepository.findDismissalsByCompanyId(companyId)
  ])
  const dismissalsByKey = new Map(
    dismissals.map((dismissal) => [dismissal.key, dismissal])
  )
  const open: TPendingItem[] = []
  const dismissed: TDismissedPendingItem[] = []
  const items = detectPendingItems(context).filter(
    (item) => canEdit || !isEditOnly(item)
  )
  for (const item of items) {
    const dismissal = isDismissible(item)
      ? dismissalsByKey.get(item.key)
      : undefined
    if (dismissal) {
      dismissed.push({
        ...item,
        dismissedAt: dismissal.createdAt,
        dismissedByName: dismissal.dismissedByName
      })
    } else {
      open.push(item)
    }
  }
  const {
    maxLunch,
    maxDailyJourney,
    maxContinuousWork,
    minBreak,
    minRestBetweenJourneys,
    maxDailyOvertime,
    maxBreakShift,
    maxPaidBreak,
    punchTolerance
  } = context.limits
  return {
    open,
    dismissed,
    limits: {
      maxLunch,
      maxDailyJourney,
      maxContinuousWork,
      minBreak,
      minRestBetweenJourneys,
      maxDailyOvertime,
      maxBreakShift,
      maxPaidBreak,
      punchTolerance
    }
  }
}

const countOpen = async (
  params: TPendingItemFindManyParams
): Promise<number> => {
  const { open } = await findManyByCompanyId(params)
  return open.length
}

const findDismissible = async ({
  companyId,
  key
}: TPendingItemKey): Promise<TPendingItem> => {
  const item = detectPendingItems(await loadContext(companyId)).find(
    (item) => item.key === key
  )
  if (!item) {
    throw new PendingItemNotFoundError(
      `Pending item ${key} not found in company ${companyId}`
    )
  }
  if (!isDismissible(item)) {
    throw new Error(`Pending item ${key} can't be dismissed`)
  }
  return item
}

const dismiss = async (data: TPendingItemDismissData): Promise<void> => {
  const validData = dismissSchema.parse(data)
  await findDismissible(validData)
  await pendingItemRepository.dismiss(validData)
}

const restore = async (params: TPendingItemKey): Promise<void> => {
  const validParams = keySchema.parse(params)
  if (!(await pendingItemRepository.restore(validParams))) {
    throw new PendingItemNotFoundError(
      `Dismissal ${validParams.key} not found in company ${validParams.companyId}`
    )
  }
}

export const pendingItemModel = {
  findManyByCompanyId,
  countOpen,
  dismiss,
  restore
}
