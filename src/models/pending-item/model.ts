import type { JourneyRegimeVersion, User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { absenceModel } from '@/models/absence/model'
import { collectiveVacationModel } from '@/models/collective-vacation/model'
import { companyModel } from '@/models/company/model'
import { deviceModel } from '@/models/device/model'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TEmployeeRequestType } from '@/models/employee-request/utils'
import { findHoliday } from '@/models/holiday/utils'
import { hoursBankModel } from '@/models/hours-bank/model'
import { getNextStartDate } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { isOddPunchDay, SCHEDULE_AGENDA_DAYS } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import type { TCompanyJourneyRules } from '@/models/journey-rules/types'
import { restRestrictionModel } from '@/models/rest-restriction/model'
import { restRuleModel } from '@/models/rest-rule/model'
import {
  getRestPlanningFinalDate,
  toRestRuleInput
} from '@/models/rest-rule/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import type { TUserShiftDays } from '@/models/shift-assignment/types'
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
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { userRepository } from '@/repositories/user-repository'

import { PendingItemNotFoundError } from './errors'
import {
  dismissSchema,
  findManyByCompanyIdSchema,
  keySchema,
  unscheduledHolidaySchema
} from './schema'
import type {
  TDismissedPendingItem,
  TPendingItem,
  TPendingItemContext,
  TPendingItemDismissData,
  TPendingItemField,
  TPendingItemFindManyParams,
  TPendingItemKey,
  TPendingItems,
  TUnscheduledHolidayParams
} from './types'
import {
  detectPendingItems,
  getKeyType,
  getPendingItemFields,
  isDismissedBy,
  isDismissible,
  isEditOnly,
  PENDING_ITEM_TYPES,
  PUNCH_ALERT_DAYS
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const MONTH_FORMAT = 'YYYY-MM'

// The Sunday rest needs the weeks of the longest interval of the regime before today and the month
// average needs the whole month, so a break that ends today is found
const loadPlannedDays = async ({
  companyId,
  today,
  finalDate,
  regimeVersions
}: {
  companyId: string
  today: string
  finalDate: string
  regimeVersions: JourneyRegimeVersion[]
}): Promise<TPendingItemContext['plannedDays']> => {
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

const findAdjustedDays = async (
  days: { userId: string; date: string }[]
): Promise<Set<string>> => {
  if (days.length === 0) return new Set()
  const dates = days
    .map(({ date }) => date)
    .toSorted((a, b) => a.localeCompare(b))
  const adjustments = await shiftAssignmentRepository.findAdjustmentsByUserIds({
    userIds: [...new Set(days.map(({ userId }) => userId))],
    initialDate: dates[0],
    finalDate: dates.at(-1)!
  })
  return new Set(adjustments.map(({ userId, date }) => `${userId}:${date}`))
}

// The odd punches and the holidays worked without a schedule reach back to the start of the open hours bank
// period, so none reaches the closing untreated (#216, #341)
const loadPunchDays = async ({
  companyId,
  today,
  users,
  rules,
  regimeVersions
}: {
  companyId: string
  today: string
  users: User[]
  rules: TCompanyJourneyRules
  regimeVersions: JourneyRegimeVersion[]
}): Promise<
  Pick<
    TPendingItemContext,
    'punchAlerts' | 'extraMinutesDays' | 'oddPunchDays' | 'unscheduledHolidays'
  >
> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const alertStart = dayjs(today)
    .subtract(PUNCH_ALERT_DAYS, 'day')
    .format(DATE_FORMAT)
  const bankStart = getNextStartDate(lastClosing) ?? alertStart
  // An older month can no longer be talked over with the employee, and a long bank period would keep them all
  const extraMinutesStart = dayjs(today)
    .subtract(1, 'month')
    .startOf('month')
    .format(DATE_FORMAT)
  const companyDays = await journeyModel.findCompanyDays({
    companyId,
    users: users.filter((user) => !isInactiveUser(user)),
    period: {
      initialDate: [bankStart, alertStart].toSorted((a, b) =>
        a.localeCompare(b)
      )[0],
      finalDate: dayjs(today).subtract(1, 'day').format(DATE_FORMAT)
    },
    rules,
    regimeVersions
  })
  const holidaysWorked = companyDays.flatMap(({ userId, days }) =>
    days
      .filter(
        ({ date, journey }) =>
          date >= bankStart && journey.alerts.includes('unscheduled-holiday')
      )
      .map(({ date, journey, punchRecords }) => ({
        userId,
        date,
        holidayName: journey.holidayName ?? '',
        punches: punchRecords.length,
        worked: journey.worked
      }))
  )
  const adjustedDays = await findAdjustedDays(holidaysWorked)
  return {
    // The holidays worked without a schedule and the extra minutes have types of their own
    punchAlerts: companyDays.flatMap(({ userId, days }) =>
      days
        .filter(({ date }) => date >= alertStart)
        .map(({ date, journey }) => ({
          userId,
          date,
          alerts: journey.alerts.filter(
            (alert) =>
              alert !== 'unscheduled-holiday' && alert !== 'extra-minutes'
          )
        }))
        .filter(({ alerts }) => alerts.length > 0)
    ),
    extraMinutesDays: companyDays.flatMap(({ userId, days }) =>
      days
        .filter(
          ({ date, journey }) =>
            date >= bankStart &&
            date >= extraMinutesStart &&
            journey.alerts.includes('extra-minutes')
        )
        .map(({ date, journey }) => ({
          userId,
          date,
          minutes: journey.extraMinutes
        }))
    ),
    unscheduledHolidays: holidaysWorked.map((day) => ({
      ...day,
      adjusted: adjustedDays.has(`${day.userId}:${day.date}`)
    })),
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

const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let result: Promise<T> | undefined
  return () => (result ??= load())
}

type TContextLoaders = {
  [K in TPendingItemField]: () => Promise<TPendingItemContext[K]>
}

// The fields made from the same data share a single read of it (#335)
const createContextLoaders = (companyId: string): TContextLoaders => {
  const today = wallClockNow().format(DATE_FORMAT)
  const plannedFinalDate = getRestPlanningFinalDate(today)
  const agendaInitialDate = dayjs(today).subtract(1, 'day').format(DATE_FORMAT)
  const agendaFinalDate = dayjs(today)
    .add(SCHEDULE_AGENDA_DAYS - 1, 'day')
    .format(DATE_FORMAT)

  const loadDevices = once(() => deviceModel.findActive(companyId))
  const loadCompany = once(() => companyModel.findUniqueById(companyId))
  const loadUsers = once(() => userRepository.findManyByCompanyId(companyId))
  const loadRules = once(() => journeyRulesModel.findByCompanyId(companyId))
  const loadRegimeVersions = once(() =>
    journeyRegimeModel.findManyByCompanyId(companyId)
  )
  const loadHolidays = once(() =>
    holidayRepository.findManyByCompanyId(companyId)
  )
  const loadCompanyDays = once(() =>
    shiftAssignmentModel.findCompanyDays({
      companyId,
      initialDate: agendaInitialDate,
      finalDate: [agendaFinalDate, plannedFinalDate].toSorted((a, b) =>
        b.localeCompare(a)
      )[0]
    })
  )
  const loadDaysIn = async (
    initialDate: string,
    finalDate: string
  ): Promise<TUserShiftDays[]> => {
    const companyDays = await loadCompanyDays()
    return companyDays.map(({ days, ...user }) => ({
      ...user,
      days: days.filter(({ date }) => date >= initialDate && date <= finalDate)
    }))
  }
  const loadPunches = once(async () => {
    const [users, rules, regimeVersions] = await Promise.all([
      loadUsers(),
      loadRules(),
      loadRegimeVersions()
    ])
    return await loadPunchDays({
      companyId,
      today,
      users,
      rules,
      regimeVersions
    })
  })

  const loaders: TContextLoaders = {
    today: async () => today,
    plannedFinalDate: async () => plannedFinalDate,
    company: async () => {
      const [{ cpfCnpj }, devices] = await Promise.all([
        loadCompany(),
        loadDevices()
      ])
      return { cpfCnpj, hasDevice: devices.length > 0 }
    },
    synchronizations: async () => {
      const statuses = await synchronizationModel.findStatuses(companyId)
      const now = new Date()
      return statuses.map(({ device, lastSucceededAt }) => ({
        device,
        lastSucceededAt,
        since: device.activatedAt,
        now
      }))
    },
    repeatedPunches: async () => {
      const lastClosing = await hoursBankClosingRepository.findLast(companyId)
      const initialDate =
        getNextStartDate(lastClosing) ??
        dayjs(today).subtract(PUNCH_ALERT_DAYS, 'day').format(DATE_FORMAT)
      return await punchRecordRepository.findRepeatedOnDevices({
        companyId,
        initialDatetime: dayjs(initialDate).toDate()
      })
    },
    overtimeBands: async () => {
      const { overtimeBands } = await loadRules()
      return overtimeBands
    },
    limits: async () => {
      const { journeyRules } = await loadRules()
      return journeyRules
    },
    users: async () => {
      const users = await loadUsers()
      return users
        .filter((user) => !isInactiveUser(user) && !isUntracked(user))
        .map(({ id, name }) => ({ id, name }))
    },
    contracts: async () => {
      const users = await loadUsers()
      return new Map(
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
      )
    },
    allUsers: async () => {
      const [users, deviceIds] = await Promise.all([
        loadUsers(),
        deviceModel.findDeviceIdsByUser(companyId)
      ])
      const idsOnDevice = new Set(Object.keys(deviceIds))
      return users.map(({ id, name, pis, cpf, status }) => ({
        id,
        name,
        pis,
        cpf,
        status,
        onDevice: idsOnDevice.has(id)
      }))
    },
    femaleUserIds: async () => {
      const users = await loadUsers()
      return new Set(
        users.filter(({ sex }) => sex === 'female').map(({ id }) => id)
      )
    },
    lastPunchDates: async () => {
      const lastPunchDatetimes =
        await punchRecordRepository.findLastDatetimesByCompanyId(companyId)
      return new Map(
        lastPunchDatetimes.flatMap(({ userId, datetime }) =>
          userId && datetime
            ? [[userId, dayjs(datetime).format(DATE_FORMAT)] as const]
            : []
        )
      )
    },
    shiftDays: () => loadDaysIn(agendaInitialDate, agendaFinalDate),
    restDays: () => loadDaysIn(today, plannedFinalDate),
    restRules: async () => {
      const restRules = await restRuleModel.findManyByCompanyId(companyId)
      return restRules.map((rule) => toRestRuleInput(rule))
    },
    restRestrictions: () =>
      restRestrictionModel.findInputsByCompanyId(companyId),
    plannedDays: async () =>
      await loadPlannedDays({
        companyId,
        today,
        finalDate: plannedFinalDate,
        regimeVersions: await loadRegimeVersions()
      }),
    shiftPatterns: () => shiftPatternModel.findManyByCompanyId(companyId),
    regimeVersions: loadRegimeVersions,
    restAbsences: () => absenceModel.findCompanyRestAbsences(companyId),
    vacationDeadlines: () => vacationPlanModel.findDeadlines(companyId),
    collectiveVacations: () => collectiveVacationModel.findChecks(companyId),
    outdatedTerminations: async () => {
      const outdatedTerminations =
        await hoursBankModel.findOutdatedTerminations(companyId)
      return outdatedTerminations.map(
        ({ user: { id, name }, termination: { startDate, endDate } }) => ({
          user: { id, name },
          startDate,
          endDate
        })
      )
    },
    punchAlerts: async () => {
      const { punchAlerts } = await loadPunches()
      return punchAlerts
    },
    extraMinutesDays: async () => {
      const { extraMinutesDays } = await loadPunches()
      return extraMinutesDays
    },
    extraMinutesMinDays: async () => {
      const { journeyRules } = await loadRules()
      return journeyRules.extraMinutesMinDays
    },
    oddPunchDays: async () => {
      const { oddPunchDays } = await loadPunches()
      return oddPunchDays
    },
    unscheduledHolidays: async () => {
      const { unscheduledHolidays } = await loadPunches()
      return unscheduledHolidays
    },
    employeeRequests: async () => {
      const employeeRequests = await employeeRequestModel.findManyByCompany({
        companyId,
        status: 'pending'
      })
      return employeeRequests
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
        )
    },
    timeSheetSignatures: () => timeSheetSignatureModel.findOpen({ companyId }),
    isHoliday: async () => {
      const holidays = await loadHolidays()
      return (date) => !!findHoliday(date, holidays)
    },
    getHolidayName: async () => {
      const holidays = await loadHolidays()
      return (date) => findHoliday(date, holidays)?.name ?? null
    }
  }
  return loaders
}

const loadContext = async (
  companyId: string,
  fields: TPendingItemField[]
): Promise<TPendingItemContext> => {
  const loaders = createContextLoaders(companyId)
  const entries = await Promise.all(
    fields.map(async (field) => [field, await loaders[field]()] as const)
  )
  return Object.fromEntries(entries) as TPendingItemContext
}

const findManyByCompanyId = async (
  params: TPendingItemFindManyParams
): Promise<TPendingItems> => {
  const { companyId, canEdit } = findManyByCompanyIdSchema.parse(params)
  const [context, dismissals] = await Promise.all([
    loadContext(companyId, [
      ...getPendingItemFields(PENDING_ITEM_TYPES),
      'limits'
    ]),
    pendingItemRepository.findDismissalsByCompanyId(companyId)
  ])
  const dismissalsByKey = new Map(
    dismissals.map((dismissal) => [dismissal.key, dismissal])
  )
  const findDismissal = (
    key: string
  ): (typeof dismissals)[number] | undefined =>
    dismissalsByKey.get(key) ??
    (getKeyType(key) === 'schedule-alert'
      ? dismissals.find((dismissal) => isDismissedBy(key, dismissal.key))
      : undefined)
  const open: TPendingItem[] = []
  const dismissed: TDismissedPendingItem[] = []
  const items = detectPendingItems(context).filter(
    (item) => canEdit || !isEditOnly(item)
  )
  for (const item of items) {
    const dismissal = isDismissible(item) ? findDismissal(item.key) : undefined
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

const findDismissible = async ({
  companyId,
  key
}: TPendingItemKey): Promise<TPendingItem> => {
  const type = getKeyType(key)
  const types = type ? [type] : []
  const context = await loadContext(companyId, getPendingItemFields(types))
  const item = detectPendingItems(context, types).find(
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
  const { companyId, key } = keySchema.parse(params)
  const dismissals =
    await pendingItemRepository.findDismissalsByCompanyId(companyId)
  const keys = dismissals
    .map((dismissal) => dismissal.key)
    .filter((dismissedKey) => isDismissedBy(key, dismissedKey))
  if (keys.length === 0) {
    throw new PendingItemNotFoundError(
      `Dismissal ${key} not found in company ${companyId}`
    )
  }
  await pendingItemRepository.restore({ companyId, keys })
}

// The employees "Escalar funcionários" can still schedule for a holiday already worked. A dismissed one was
// accepted without a schedule, so it isn't marked
const findUnscheduledHolidayUserIds = async (
  params: TUnscheduledHolidayParams
): Promise<string[]> => {
  const { companyId, date } = unscheduledHolidaySchema.parse(params)
  const type = 'unscheduled-holiday'
  const [context, dismissals] = await Promise.all([
    loadContext(companyId, getPendingItemFields([type])),
    pendingItemRepository.findDismissalsByCompanyId(companyId)
  ])
  const dismissedKeys = new Set(dismissals.map(({ key }) => key))
  return detectPendingItems(context, [type]).flatMap((item) =>
    item.type === type &&
    item.date === date &&
    !item.adjusted &&
    !dismissedKeys.has(item.key)
      ? [item.user.id]
      : []
  )
}

export const pendingItemModel = {
  findManyByCompanyId,
  findUnscheduledHolidayUserIds,
  dismiss,
  restore
}
