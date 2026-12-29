import { z } from 'zod'

import type {
  JourneyRegimeVersion,
  OvertimeBand,
  ShiftPattern,
  TShiftPatternWithVersions,
  User
} from '@/infra/database/types'
import type { TRestAbsence } from '@/models/absence/types'
import type { TCollectiveVacationCheck } from '@/models/collective-vacation/types'
import type { TCompanySetup, TCompanySetupStep } from '@/models/company/utils'
import type { TScheduleContractBreak } from '@/models/contract-limit/utils'
import type { TDeviceSummary } from '@/models/device/types'
import type { TEmployeeRequestType } from '@/models/employee-request/utils'
import type {
  TAlertLimits,
  TContractUser,
  TPunchAlert,
  TScheduleAlert
} from '@/models/journey/types'
import type {
  TRegimeLimitBreak,
  TSundayRestBreak,
  TWeeklyRestBreak
} from '@/models/journey-regime/utils'
import type {
  TRestRestrictionInput,
  TRestRestrictionSummary
} from '@/models/rest-restriction/utils'
import type { TRestRuleInput, TRestUserDays } from '@/models/rest-rule/utils'
import type { TUserShiftDays } from '@/models/shift-assignment/types'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import type { TSignatureState } from '@/models/time-sheet-signature/types'
import type { TVacationDeadline } from '@/models/vacation-plan/types'

import {
  dismissSchema,
  findManyByCompanyIdSchema,
  keySchema,
  unscheduledHolidaySchema
} from './schema'

export type TPendingItemUser = Pick<User, 'id' | 'name'>

export type TPendingEmployeeRequest = {
  id: string
  user: TPendingItemUser
  requestType: TEmployeeRequestType
  startDate: string
  endDate: string
  newRestDate: string | null
  time: number | null
  justificationTypeName: string | null
}

export type TPendingItem = { key: string } & (
  | { type: 'company-setup'; step: TCompanySetupStep }
  | { type: 'device-swap'; deviceName: string; serialNumber: string }
  | {
      type: 'overdue-synchronization'
      deviceName: string
      lastSucceededAt: Date | null
    }
  | {
      type: 'repeated-punch'
      user: TPendingItemUser
      date: string
      // The minutes of the day
      time: number
      deviceNames: string[]
    }
  | { type: 'user-without-schedule'; user: TPendingItemUser }
  | {
      type: 'unnamed-user'
      user: TPendingItemUser
      lastPunchDate: string | null
    }
  | { type: 'dismissed-on-device'; user: TPendingItemUser }
  | { type: 'incomplete-contract'; user: TPendingItemUser }
  | ({
      type: 'contract-limit'
      user: TPendingItemUser
      // The days of the period past the limit, or the weeks for the weekly limit, from `date` on
      count: number
    } & TScheduleContractBreak)
  | {
      type: 'schedule-alert'
      user: TPendingItemUser
      // The days with the alert, in order
      dates: string[]
      alert: TScheduleAlert
      // Of the worst day
      dailyLimit: number | null
    }
  | {
      type: 'punch-alert'
      user: TPendingItemUser
      date: string
      alert: TPunchAlert
    }
  | {
      type: 'extra-minutes'
      user: TPendingItemUser
      // YYYY-MM
      month: string
      days: number
      minutes: number
    }
  | {
      type: 'odd-punches'
      user: TPendingItemUser
      date: string
      punches: number
    }
  | {
      type: 'unscheduled-holiday'
      user: TPendingItemUser
      date: string
      holidayName: string
      punches: number
      worked: number
      // The day already has an adjustment, which scheduling the employees leaves out
      adjusted: boolean
    }
  | {
      type: 'unmoved-rest'
      user: TPendingItemUser
      date: string
      ruleName: string
    }
  | ({
      type: 'regime-limit'
      shiftPattern: Pick<ShiftPattern, 'id' | 'name'>
      // The weekly limit is checked by each link, whose fixed days off change the week (#299)
      user: TPendingItemUser | null
    } & Omit<TRegimeLimitBreak, 'versionId' | 'regimeVersionId'>)
  | {
      type: 'holiday-limit'
      user: TPendingItemUser
      date: string
      holidayName: string
      minutes: number
      limitMinutes: number
    }
  | {
      type: 'unjustified-absence'
      user: TPendingItemUser
      date: string
      availableRests: number
    }
  | ({ type: 'weekly-rest'; user: TPendingItemUser } & TWeeklyRestBreak)
  | ({ type: 'sunday-rest'; user: TPendingItemUser } & TSundayRestBreak)
  | {
      type: 'vacation-deadline'
      user: TPendingItemUser
      // The end of the concession period (CLT art. 134)
      date: string
      acquisitionStart: string
      remainingDays: number
    }
  | ({ type: 'outdated-collective-vacation' } & Pick<
      TCollectiveVacationCheck,
      'startDate' | 'endDate' | 'groupName'
    >)
  | {
      type: 'collective-vacation-start'
      user: TPendingItemUser
      // The first day of the collective vacation, in the 2 days before a day off (CLT art. 134, § 3º)
      date: string
    }
  | {
      type: 'outdated-termination'
      user: TPendingItemUser
      // The dismissal date, the last day of the termination
      date: string
      startDate: string
    }
  | ({ type: 'employee-request' } & TPendingEmployeeRequest)
  | {
      type: 'time-sheet-signature'
      // YYYY-MM
      month: string
      awaiting: number
      // The ones answered for data that changed since, among the awaiting ones
      outdated: number
    }
  | {
      type: 'time-sheet-disagreement'
      user: TPendingItemUser
      month: string
      comment: string
    }
  | {
      type: 'rest-restriction-break'
      users: TPendingItemUser[]
      date: string
      restriction: TRestRestrictionSummary
    }
)

export type TPendingItemType = TPendingItem['type']

export type TDismissedPendingItem = TPendingItem & {
  dismissedAt: Date
  dismissedByName: string | null
}

export type TPendingItems = {
  open: TPendingItem[]
  dismissed: TDismissedPendingItem[]
  limits: TAlertLimits
}

export type TPendingItemContext = {
  today: string
  company: TCompanySetup
  // One for each active device, counted from when it was registered while it never synchronized
  synchronizations: {
    device: Pick<TDeviceSummary, 'id' | 'name' | 'pendingSerialNumber'>
    lastSucceededAt: Date | null
    since: Date
    now: Date
  }[]
  // The punches of the same employee at the same minute on more than one device, from the same start as the odd
  // punches (#346)
  repeatedPunches: { userId: string; datetime: Date; deviceNames: string[] }[]
  overtimeBands: Pick<OvertimeBand, 'dayKind'>[]
  // The active employees under the journey control: the schedule of one outside it (CLT art. 62) is only planning
  users: TPendingItemUser[]
  contracts: ReadonlyMap<string, TContractUser>
  // Every employee, the inactive ones included, since a former employee may lack a name and a dismissed one
  // may still be on the device
  allUsers: (TPendingItemUser &
    Pick<User, 'pis' | 'cpf' | 'status'> & { onDevice: boolean })[]
  // The date (YYYY-MM-DD) of the last punch of each employee
  lastPunchDates: Map<string, string>
  shiftDays: TUserShiftDays[]
  limits: TAlertLimits
  restRules: TRestRuleInput[]
  restDays: TRestUserDays[]
  restRestrictions: TRestRestrictionInput[]
  // The days of the active employees with the moves of the rest rules, as generating each month leaves
  // them, so a day off counts on the day it moved to
  plannedDays: {
    userId: string
    days: Pick<
      TResolvedDay,
      'date' | 'kind' | 'scheduledKind' | 'holidayOff' | 'pairs'
    >[]
  }[]
  plannedFinalDate: string
  femaleUserIds: ReadonlySet<string>
  shiftPatterns: TShiftPatternWithVersions[]
  regimeVersions: JourneyRegimeVersion[]
  restAbsences: TRestAbsence[]
  vacationDeadlines: TVacationDeadline[]
  collectiveVacations: TCollectiveVacationCheck[]
  // The saved terminations whose recalculation differs, which the editor hasn't recalculated or kept
  outdatedTerminations: {
    user: TPendingItemUser
    startDate: string
    endDate: string
  }[]
  // The alerts of the punches of the active employees, in the days of PUNCH_ALERT_DAYS
  punchAlerts: { userId: string; date: string; alerts: TPunchAlert[] }[]
  // The days of the active employees with the extra-minutes alert, in the current month and the one before, from
  // the start of the open hours bank period (#355)
  extraMinutesDays: { userId: string; date: string; minutes: number }[]
  extraMinutesMinDays: number
  // The calculated days of the active employees with odd punches, from the start of the open hours bank
  // period (or the days of PUNCH_ALERT_DAYS without a closing) to the day before today
  oddPunchDays: { userId: string; date: string; punches: number }[]
  // The holidays off the active employees worked on without being scheduled, in the same days
  unscheduledHolidays: {
    userId: string
    date: string
    holidayName: string
    punches: number
    worked: number
    adjusted: boolean
  }[]
  // The requests of the employees still waiting for an editor (#227)
  employeeRequests: TPendingEmployeeRequest[]
  // The months sent for signature still waiting for the employees and the disagreements (#229)
  timeSheetSignatures: Pick<
    TSignatureState,
    'month' | 'user' | 'status' | 'lastAnswer'
  >[]
  isHoliday: (date: string) => boolean
  getHolidayName: (date: string) => string | null
}

export type TPendingItemField = keyof TPendingItemContext

// Each detector names the fields it reads, so checking a single type loads only its data (#335)
export type TPendingItemDetector<T extends TPendingItemField> = (
  context: Pick<TPendingItemContext, T>
) => TPendingItem[]

export type TPendingItemDismissData = z.infer<typeof dismissSchema>

export type TPendingItemKey = z.infer<typeof keySchema>

export type TUnscheduledHolidayParams = z.infer<typeof unscheduledHolidaySchema>

export type TPendingItemFindManyParams = z.infer<
  typeof findManyByCompanyIdSchema
>
