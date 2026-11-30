import type { User } from '@/infra/database/types'
import type { TAlertLimits } from '@/models/journey/types'
import { summarizeScheduleDays } from '@/models/journey/utils'
import type { TUserShiftDays } from '@/models/shift-assignment/types'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type { TAgendaDay, TAgendaRow } from './types'

// The shift days start the day before the agenda, for the rest between journeys of its first day
export const buildAgendaRow = ({
  user,
  shiftDays,
  limits,
  initialDate
}: {
  user: User
  shiftDays: Pick<TUserShiftDays, 'assignments' | 'days'> | undefined
  limits: TAlertLimits
  initialDate: string
}): TAgendaRow => {
  const summaries = summarizeScheduleDays(
    shiftDays?.days ?? [],
    limits,
    initialDate
  )
  const days = summaries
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
      : days.map(({ date, kind, adjusted, pairs, lunch, journey, alerts }) => ({
          date,
          kind,
          adjusted,
          pairs,
          lunch,
          journey,
          alerts
        }))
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
