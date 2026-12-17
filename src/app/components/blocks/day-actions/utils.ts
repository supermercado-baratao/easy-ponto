import {
  getMonth,
  isRestAbsence,
  type TRestBalance
} from '@/models/absence/utils'
import type { TJourney } from '@/models/journey/types'

// One page may list the same date of several employees (#220)
export const getDayActionsId = (userId: string, date: string): string =>
  `day-actions-${userId}-${date}`

export const DAY_ACTIONS_FALLBACK_FOCUS = 'data-day-actions-fallback-focus'

// A page filtered by the situation of the day hides the row an action took out of the filter, so the focus goes
// to the element the page marks instead (#220)
export const getDayActionsFinalFocus = (
  userId: string,
  date: string
): HTMLElement | null => {
  const trigger = document.querySelector<HTMLElement>(
    `#${getDayActionsId(userId, date)}`
  )
  return trigger?.checkVisibility()
    ? trigger
    : document.querySelector<HTMLElement>(
        `[${CSS.escape(DAY_ACTIONS_FALLBACK_FOCUS)}]`
      )
}

export type TBreakAction = 'mark' | 'unmark'

export const getBreakAction = ({
  preAssignedBreaks,
  ungrantedBreaks
}: TJourney): TBreakAction | null => {
  if (ungrantedBreaks.length > 0) return 'unmark'
  return preAssignedBreaks.length > 0 ? 'mark' : null
}

// An accepted day keeps its note, which the editor may change
export type TScheduleAction =
  { accepted: false } | { accepted: true; note: string | null }

export const getScheduleAction = ({
  alerts,
  scheduleAcceptance
}: TJourney): TScheduleAction | null => {
  if (scheduleAcceptance) {
    return { accepted: true, note: scheduleAcceptance.note }
  }
  return alerts.includes('off-schedule-punch') ? { accepted: false } : null
}

export type TExceptionAction = 'create' | 'remove'

export const getExceptionAction = ({
  exception
}: TJourney): TExceptionAction | null => {
  if (!exception) return null
  return exception === 'absence' ? 'remove' : 'create'
}

export type TSalaryAction = 'create' | 'remove'

// Only an absence the regime sends to the bank may be discounted from the salary instead (#286)
export const getSalaryAction = ({
  absence,
  absenceTreatment,
  salaryDiscounted
}: TJourney): TSalaryAction | null => {
  if (salaryDiscounted) return 'remove'
  return absenceTreatment === 'bank' && absence > 0 ? 'create' : null
}

export const getRestBalanceOfDay = (
  balances: TRestBalance[],
  date: string,
  journey: TJourney
): TRestBalance | null => {
  if (!isRestAbsence(journey)) return null
  const balance = balances.find(({ month }) => month === getMonth(date))
  return balance && balance.available.length > 0 ? balance : null
}
