import type { Dayjs } from 'dayjs'

import type { UserGroup } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TJourney, TJourneyDay } from '@/models/journey/types'
import { mergeExcused } from '@/models/journey/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { getDescendantIds, getGroupLabel } from '@/models/user-group/utils'

import type {
  TAbsenteeismGroupRow,
  TAbsenteeismMonth,
  TAbsenteeismValues,
  THolidayWork,
  TJustificationTypeTotal
} from './types'

const DATE_FORMAT = 'YYYY-MM-DD'

const MONTH_FORMAT = 'YYYY-MM'

// The days up to yesterday of the last 12 months, the current one included, since today is still open
export const getLastTwelveMonths = (now: Dayjs): TPunchRecordPeriod => ({
  initialDate: now.startOf('month').subtract(11, 'month').format(DATE_FORMAT),
  finalDate: now.subtract(1, 'day').format(DATE_FORMAT)
})

const EMPTY_VALUES: TAbsenteeismValues = {
  expected: 0,
  absence: 0,
  lateness: 0,
  earlyLeave: 0,
  justified: 0
}

const sumMinutes = (items: { minutes: number }[]): number =>
  items.reduce((total, { minutes }) => total + minutes, 0)

// The excused time left the expected hours, so the hours to compare with take it back, or a medical leave
// would lower its own base
const getScheduledMinutes = (
  journey: Pick<TJourney, 'expected' | 'excused' | 'salaryJustified'>
): number =>
  journey.expected +
  sumMinutes(journey.excused) +
  sumMinutes(journey.salaryJustified)

export const getDayAbsenteeism = (
  journey: Pick<
    TJourney,
    | 'expected'
    | 'absence'
    | 'lateness'
    | 'earlyLeave'
    | 'excused'
    | 'salaryJustified'
    | 'compensations'
  >,
  absenceTypeIds: ReadonlySet<string>
): TAbsenteeismValues => ({
  expected: getScheduledMinutes(journey),
  absence: journey.absence,
  lateness: journey.lateness,
  earlyLeave: journey.earlyLeave,
  justified: sumMinutes(
    [
      ...journey.excused,
      ...journey.salaryJustified,
      ...journey.compensations
    ].filter(({ typeId }) => absenceTypeIds.has(typeId))
  )
})

export const sumAbsenteeism = (
  values: TAbsenteeismValues[]
): TAbsenteeismValues => {
  const total = { ...EMPTY_VALUES }
  for (const value of values) {
    total.expected += value.expected
    total.absence += value.absence
    total.lateness += value.lateness
    total.earlyLeave += value.earlyLeave
    total.justified += value.justified
  }
  return total
}

export const getAbsenceMinutes = ({
  absence,
  lateness,
  earlyLeave,
  justified
}: TAbsenteeismValues): number => absence + lateness + earlyLeave + justified

export const getAbsenteeismRate = (
  values: TAbsenteeismValues
): number | null =>
  values.expected === 0 ? null : getAbsenceMinutes(values) / values.expected

export const sumUserDays = (
  days: TJourneyDay[],
  absenceTypeIds: ReadonlySet<string>
): TAbsenteeismValues =>
  sumAbsenteeism(
    days.map(({ journey }) => getDayAbsenteeism(journey, absenceTypeIds))
  )

// A month without calculated days still has a row, so the table and the spreadsheet show the whole period
export const sumByMonth = (
  period: TPunchRecordPeriod,
  days: TJourneyDay[],
  absenceTypeIds: ReadonlySet<string>
): TAbsenteeismMonth[] => {
  const months: string[] = []
  for (
    let month = dayjs(period.initialDate).startOf('month');
    month.format(DATE_FORMAT) <= period.finalDate;
    month = month.add(1, 'month')
  ) {
    months.push(month.format(MONTH_FORMAT))
  }
  return months.map((month) => ({
    month,
    ...sumUserDays(
      days.filter(({ date }) => date.startsWith(month)),
      absenceTypeIds
    )
  }))
}

// A group counts the employees of the groups inside it, and an employee of two groups counts in both
export const sumByGroup = (
  groups: Pick<UserGroup, 'id' | 'name' | 'parentId'>[],
  rows: (TAbsenteeismValues & { groupIds: string[] })[]
): TAbsenteeismGroupRow[] =>
  groups
    .map((group) => {
      const groupIds = new Set([
        group.id,
        ...getDescendantIds(groups, group.id)
      ])
      const members = rows.filter((row) =>
        row.groupIds.some((id) => groupIds.has(id))
      )
      return {
        groupId: group.id,
        label: getGroupLabel(groups, group.id),
        users: members.length,
        ...sumAbsenteeism(members)
      }
    })
    .filter(({ users }) => users > 0)
    .toSorted((a, b) => a.label.localeCompare(b.label, 'pt-BR'))

// A whole day is one whose scheduled time the type covered entirely
export const sumJustificationTypes = (
  days: TJourneyDay[]
): TJustificationTypeTotal[] => {
  const totals = new Map<string, TJustificationTypeTotal>()
  for (const { journey } of days) {
    const scheduled = getScheduledMinutes(journey)
    for (const { typeId, minutes } of mergeExcused(
      journey.excused,
      journey.salaryJustified,
      journey.compensations
    )) {
      const total = totals.get(typeId) ?? { typeId, days: 0, minutes: 0 }
      totals.set(typeId, {
        typeId,
        days: total.days + (scheduled > 0 && minutes >= scheduled ? 1 : 0),
        minutes: total.minutes + minutes
      })
    }
  }
  return totals.values().toArray()
}

// The 12x36 covers the holiday only for whoever follows it, so the mark is of each employee (#160)
export const findHolidayWork = (
  users: {
    userId: string
    name: string
    pis: string | null
    days: TJourneyDay[]
  }[]
): THolidayWork[] => {
  const holidays = new Map<string, THolidayWork>()
  for (const { userId, name, pis, days } of users) {
    for (const { date, punchRecords, journey } of days) {
      if (!journey.holidayName || punchRecords.length === 0) continue

      const holiday = holidays.get(date) ?? {
        date,
        name: journey.holidayName,
        users: []
      }
      holiday.users.push({
        userId,
        name,
        pis,
        minutes: journey.worked,
        compensated: journey.compensatedHoliday
      })
      holidays.set(date, holiday)
    }
  }
  return holidays
    .values()
    .map((holiday) => ({
      ...holiday,
      users: holiday.users.toSorted((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      )
    }))
    .toArray()
    .toSorted((a, b) => a.date.localeCompare(b.date))
}
