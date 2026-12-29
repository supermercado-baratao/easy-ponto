import { detectCollectiveVacationStarts } from './_utils/collective-vacation-start'
import { detectCompanySetup } from './_utils/company-setup'
import { detectContractLimits } from './_utils/contract-limit'
import { detectDeviceSwap } from './_utils/device-swap'
import { detectDismissedOnDevice } from './_utils/dismissed-on-device'
import { detectEmployeeRequests } from './_utils/employee-request'
import { detectExtraMinutes } from './_utils/extra-minutes'
import { detectHolidayLimits } from './_utils/holiday-limit'
import { detectIncompleteContracts } from './_utils/incomplete-contract'
import { detectOddPunches } from './_utils/odd-punches'
import { detectOutdatedCollectiveVacations } from './_utils/outdated-collective-vacation'
import { detectOutdatedTerminations } from './_utils/outdated-termination'
import { detectOverdueSynchronization } from './_utils/overdue-synchronization'
import { detectPunchAlerts } from './_utils/punch-alert'
import { detectRegimeLimits } from './_utils/regime-limit'
import { detectRepeatedPunches } from './_utils/repeated-punch'
import { detectRestRestrictionBreaks } from './_utils/rest-restriction-break'
import { detectScheduleAlerts } from './_utils/schedule-alert'
import { detectSundayRests } from './_utils/sunday-rest'
import {
  detectTimeSheetDisagreements,
  detectTimeSheetSignatures
} from './_utils/time-sheet-signature'
import { detectUnjustifiedAbsences } from './_utils/unjustified-absence'
import { detectUnmovedRests } from './_utils/unmoved-rest'
import { detectUnnamedUsers } from './_utils/unnamed-user'
import { detectUnscheduledHolidays } from './_utils/unscheduled-holiday'
import { detectUsersWithoutSchedule } from './_utils/user-without-schedule'
import { detectVacationDeadlines } from './_utils/vacation-deadline'
import { detectWeeklyRests } from './_utils/weekly-rest'
import type {
  TPendingItem,
  TPendingItemContext,
  TPendingItemDetector,
  TPendingItemField,
  TPendingItemType
} from './types'

// The punches of the day in progress aren't checked, so the period ends the day before today
export const PUNCH_ALERT_DAYS = 30

type TPendingItemRegistration = {
  fields: readonly TPendingItemField[]
  detect: TPendingItemDetector<TPendingItemField>
}

// The fields come first in the inference, so one the detector reads and the list lacks is a type error
const register = <T extends TPendingItemField>(
  fields: readonly T[],
  detect: TPendingItemDetector<NoInfer<T>>
): TPendingItemRegistration => ({ fields, detect })

// The order of the list is the order of the groups on the page, and the key of an item starts with its type
const PENDING_ITEM_DETECTORS: Record<
  TPendingItemType,
  TPendingItemRegistration
> = {
  'company-setup': register(['company', 'overtimeBands'], detectCompanySetup),
  'device-swap': register(['synchronizations'], detectDeviceSwap),
  'overdue-synchronization': register(
    ['synchronizations'],
    detectOverdueSynchronization
  ),
  'employee-request': register(['employeeRequests'], detectEmployeeRequests),
  'user-without-schedule': register(
    ['today', 'users', 'shiftDays'],
    detectUsersWithoutSchedule
  ),
  'unnamed-user': register(['allUsers', 'lastPunchDates'], detectUnnamedUsers),
  'dismissed-on-device': register(['allUsers'], detectDismissedOnDevice),
  'incomplete-contract': register(
    ['users', 'contracts'],
    detectIncompleteContracts
  ),
  'regime-limit': register(
    ['today', 'users', 'shiftPatterns', 'restDays', 'regimeVersions'],
    detectRegimeLimits
  ),
  'contract-limit': register(
    ['today', 'users', 'contracts', 'plannedDays', 'plannedFinalDate'],
    detectContractLimits
  ),
  'holiday-limit': register(
    ['users', 'restDays', 'regimeVersions', 'getHolidayName'],
    detectHolidayLimits
  ),
  'schedule-alert': register(
    ['today', 'users', 'shiftDays', 'limits', 'regimeVersions'],
    detectScheduleAlerts
  ),
  'punch-alert': register(['allUsers', 'punchAlerts'], detectPunchAlerts),
  'extra-minutes': register(
    ['allUsers', 'extraMinutesDays', 'extraMinutesMinDays'],
    detectExtraMinutes
  ),
  'odd-punches': register(['allUsers', 'oddPunchDays'], detectOddPunches),
  'repeated-punch': register(
    ['allUsers', 'repeatedPunches'],
    detectRepeatedPunches
  ),
  'unscheduled-holiday': register(
    ['allUsers', 'unscheduledHolidays'],
    detectUnscheduledHolidays
  ),
  'unmoved-rest': register(
    ['users', 'restRules', 'restDays', 'isHoliday'],
    detectUnmovedRests
  ),
  'weekly-rest': register(
    ['today', 'users', 'plannedDays', 'plannedFinalDate', 'regimeVersions'],
    detectWeeklyRests
  ),
  'sunday-rest': register(
    [
      'today',
      'users',
      'femaleUserIds',
      'plannedDays',
      'plannedFinalDate',
      'regimeVersions'
    ],
    detectSundayRests
  ),
  'rest-restriction-break': register(
    ['users', 'restDays', 'restRestrictions'],
    detectRestRestrictionBreaks
  ),
  'unjustified-absence': register(
    ['allUsers', 'restAbsences'],
    detectUnjustifiedAbsences
  ),
  'vacation-deadline': register(['vacationDeadlines'], detectVacationDeadlines),
  'outdated-collective-vacation': register(
    ['collectiveVacations'],
    detectOutdatedCollectiveVacations
  ),
  'collective-vacation-start': register(
    ['collectiveVacations'],
    detectCollectiveVacationStarts
  ),
  'outdated-termination': register(
    ['outdatedTerminations'],
    detectOutdatedTerminations
  ),
  'time-sheet-signature': register(
    ['timeSheetSignatures'],
    detectTimeSheetSignatures
  ),
  'time-sheet-disagreement': register(
    ['timeSheetSignatures'],
    detectTimeSheetDisagreements
  )
}

export const PENDING_ITEM_TYPES = Object.keys(
  PENDING_ITEM_DETECTORS
) as TPendingItemType[]

// The setup is what lets the rest work, so it stays until it is done, and so does the synchronization,
// which leaves the list once the device data arrives again, or once the editor confirms or rejects the
// swap of the device. An outdated termination is dismissed by keeping its saved value, so the warning
// comes back when the calculation changes again. An employee's request leaves the list once it is approved or
// refused (#227)
const UNDISMISSIBLE_PENDING_ITEM_TYPES: ReadonlySet<TPendingItemType> = new Set(
  [
    'company-setup',
    'device-swap',
    'overdue-synchronization',
    'employee-request',
    'outdated-termination'
  ]
)

// The setup and the synchronization are resolved in /configuracoes, which only edits, and only an editor
// approves or refuses an employee's request, so only the editors see them
const EDIT_ONLY_PENDING_ITEM_TYPES: ReadonlySet<TPendingItemType> = new Set([
  'company-setup',
  'device-swap',
  'overdue-synchronization',
  'employee-request'
])

export const isEditOnly = ({ type }: Pick<TPendingItem, 'type'>): boolean =>
  EDIT_ONLY_PENDING_ITEM_TYPES.has(type)

export const isDismissible = ({ type }: Pick<TPendingItem, 'type'>): boolean =>
  !UNDISMISSIBLE_PENDING_ITEM_TYPES.has(type)

export const getPendingItemFields = (
  types: TPendingItemType[]
): TPendingItemField[] => [
  ...new Set(types.flatMap((type) => PENDING_ITEM_DETECTORS[type].fields))
]

export const getKeyType = (key: string): TPendingItemType | null =>
  PENDING_ITEM_TYPES.find((type) => key.split(':', 1)[0] === type) ?? null

const splitSeverity = (key: string): { group: string; severity: number } => {
  const index = key.lastIndexOf(':')
  return { group: key.slice(0, index), severity: Number(key.slice(index + 1)) }
}

// The days of a schedule alert change every day, so its dismissal also holds for the milder ones, or a
// Saturday that alternates would bring it back every other week (#334)
export const isDismissedBy = (key: string, dismissedKey: string): boolean => {
  if (key === dismissedKey) return true
  if (getKeyType(key) !== 'schedule-alert') return false
  const item = splitSeverity(key)
  const dismissed = splitSeverity(dismissedKey)
  return item.group === dismissed.group && dismissed.severity >= item.severity
}

// The context needs only the fields of the types, which `getPendingItemFields` lists
export const detectPendingItems = (
  context: TPendingItemContext,
  types: TPendingItemType[] = PENDING_ITEM_TYPES
): TPendingItem[] =>
  types.flatMap((type) => PENDING_ITEM_DETECTORS[type].detect(context))
