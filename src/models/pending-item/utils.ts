import { detectCollectiveVacationStarts } from './_utils/collective-vacation-start'
import { detectCompanySetup } from './_utils/company-setup'
import { detectContractLimits } from './_utils/contract-limit'
import { detectDeviceSwap } from './_utils/device-swap'
import { detectDismissedOnDevice } from './_utils/dismissed-on-device'
import { detectEmployeeRequests } from './_utils/employee-request'
import { detectHolidayLimits } from './_utils/holiday-limit'
import { detectIncompleteContracts } from './_utils/incomplete-contract'
import { detectOddPunches } from './_utils/odd-punches'
import { detectOutdatedCollectiveVacations } from './_utils/outdated-collective-vacation'
import { detectOutdatedTerminations } from './_utils/outdated-termination'
import { detectOverdueSynchronization } from './_utils/overdue-synchronization'
import { detectPunchAlerts } from './_utils/punch-alert'
import { detectRegimeLimits } from './_utils/regime-limit'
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
import { detectUsersWithoutSchedule } from './_utils/user-without-schedule'
import { detectVacationDeadlines } from './_utils/vacation-deadline'
import { detectWeeklyRests } from './_utils/weekly-rest'
import type {
  TPendingItem,
  TPendingItemContext,
  TPendingItemDetector,
  TPendingItemType
} from './types'

// The punches of the day in progress aren't checked, so the period ends the day before today
export const PUNCH_ALERT_DAYS = 30

// The order of the list is the order of the groups on the page
const PENDING_ITEM_DETECTORS: TPendingItemDetector[] = [
  detectCompanySetup,
  detectDeviceSwap,
  detectOverdueSynchronization,
  detectEmployeeRequests,
  detectUsersWithoutSchedule,
  detectUnnamedUsers,
  detectDismissedOnDevice,
  detectIncompleteContracts,
  detectRegimeLimits,
  detectContractLimits,
  detectHolidayLimits,
  detectScheduleAlerts,
  detectPunchAlerts,
  detectOddPunches,
  detectUnmovedRests,
  detectWeeklyRests,
  detectSundayRests,
  detectRestRestrictionBreaks,
  detectUnjustifiedAbsences,
  detectVacationDeadlines,
  detectOutdatedCollectiveVacations,
  detectCollectiveVacationStarts,
  detectOutdatedTerminations,
  detectTimeSheetSignatures,
  detectTimeSheetDisagreements
]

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

export const detectPendingItems = (
  context: TPendingItemContext
): TPendingItem[] => PENDING_ITEM_DETECTORS.flatMap((detect) => detect(context))
