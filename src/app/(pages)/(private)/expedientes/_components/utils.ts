import type { JourneyRegimeVersion, User } from '@/infra/database/types'
import { findScheduleContractBreaks } from '@/models/contract-limit/utils'
import type { TAlertLimits } from '@/models/journey/types'
import { summarizeScheduleDays } from '@/models/journey/utils'
import type { TUserShiftDays } from '@/models/shift-assignment/types'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'
import { isUntracked } from '@/models/user/utils'

import type { TAgendaDay, TAgendaRow } from './types'

// The shift days start before the agenda, for the rest between journeys of its first day and the weekly limit
// of the contract
export const buildAgendaRow = ({
  user,
  shiftDays,
  limits,
  regimeVersions,
  initialDate
}: {
  user: User
  shiftDays: Pick<TUserShiftDays, 'assignments' | 'days'> | undefined
  limits: TAlertLimits
  regimeVersions: JourneyRegimeVersion[]
  initialDate: string
}): TAgendaRow => {
  const summaries = summarizeScheduleDays(
    shiftDays?.days ?? [],
    limits,
    regimeVersions,
    initialDate
  )
  // The schedule of an employee outside the journey control is only planning, and they have no contract limit
  const contractBreaks = isUntracked(user)
    ? []
    : findScheduleContractBreaks(user, shiftDays?.days ?? [])
  const days = summaries.map((day) => ({
    ...day,
    alerts: [
      ...day.alerts,
      ...contractBreaks
        .filter(({ date }) => date === day.date)
        .map(({ alert }) => alert)
    ]
  }))
  const firstDate = days[0]?.date ?? ''
  const lastDate = days.at(-1)?.date ?? ''
  return {
    user,
    shiftPatternNames: [
      ...new Set(
        (shiftDays?.assignments ?? [])
          .filter(
            ({ startDate, endDate }) =>
              startDate <= lastDate &&
              (endDate === null || endDate >= firstDate)
          )
          .map(({ shiftPattern }) => shiftPattern.name)
      )
    ],
    days: days.every(({ kind }) => kind === 'unassigned')
      ? null
      : days.map(
          ({
            date,
            kind,
            adjusted,
            pairs,
            lunch,
            journey,
            dailyLimit,
            alerts
          }) => ({
            date,
            kind,
            adjusted,
            pairs,
            lunch,
            journey,
            dailyLimit,
            alerts
          })
        )
  }
}

const isSameTime = (first: number, second: number): boolean =>
  first % MINUTES_PER_DAY === second % MINUTES_PER_DAY

export const hasEntryOrExitAt = (
  days: Pick<TAgendaDay, 'pairs'>[] | null,
  minutes: number
): boolean =>
  !!days?.some(({ pairs }) => {
    const first = pairs[0]?.entry
    const last = pairs.at(-1)?.exit
    return (
      (first !== undefined && isSameTime(first, minutes)) ||
      (last !== undefined && isSameTime(last, minutes))
    )
  })
