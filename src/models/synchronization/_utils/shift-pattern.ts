import { TIME_FIELDS, WEEKDAYS } from '@/constants/time'
import type {
  TShiftAssignmentWithPattern,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  getUsualWorkday,
  planLinkReplacement,
  toPairs
} from '@/models/shift-assignment/utils'
import { createSchema as shiftPatternCreateSchema } from '@/models/shift-pattern/schema'
import {
  formatCycleTime,
  getDayTimeFieldName,
  getDayTimes,
  getWeeklyCycleDay,
  groupWorkdays,
  isDayOff,
  isSameShiftPatternName,
  MINUTES_PER_DAY,
  selectVersionInEffect,
  type TCycleDay
} from '@/models/shift-pattern/utils'
import type { TReportSchedule } from '@/models/time-card-report/types'
import { getWeekdayTimeFieldName } from '@/models/time-card-report/utils'
import type { TShiftPatternVersionData } from '@/repositories/shift-pattern-repository'

import type { TScheduleGroup, TScheduleSuggestion } from '../types'
import type { TUserMatches } from './report'
import {
  findReportMismatch,
  findSimilarPattern,
  type TScheduleStretch,
  type TWeekTimes,
  type TWorkedDay
} from './schedule-suggestion'

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

const WEEK_LENGTH = WEEKDAYS.length

export type TImportedShiftPattern = {
  key: string
  name: string
  // The report prints the week from Monday, so the imported patterns are weekly (#299)
  kind: 'weekly'
  version: TShiftPatternVersionData
}

export type TImportedShiftAssignment = {
  userId: string
  startDate: string
  cycleStartDay: number
} & ({ shiftPatternId: string } | { shiftPatternKey: string })

const getDaysKey = (days: TCycleDay[]): string =>
  JSON.stringify(
    days
      .toSorted((a, b) => a.cycleDay - b.cycleDay)
      .map((day) => getDayTimes(day))
  )

const toVersion = (
  companyId: string,
  schedule: TReportSchedule
): TShiftPatternVersionData | null => {
  const times = Object.fromEntries(
    WEEKDAYS.flatMap(({ key }, index) =>
      TIME_FIELDS.map((field) => [
        getDayTimeFieldName(index + 1, field),
        schedule[getWeekdayTimeFieldName(key, field)] ?? ''
      ])
    )
  )
  if (Object.values(times).every((time) => time === '')) return null
  const { version } = shiftPatternCreateSchema.parse({
    companyId,
    name: 'Horário importado',
    kind: 'weekly',
    startDate: schedule.startDate,
    cycleLength: WEEK_LENGTH,
    ...times
  })
  return version
}

const toCycleDays = (week: TWeekTimes): TCycleDay[] =>
  week.map((times, index) => ({
    cycleDay: index + 1,
    ...(Object.fromEntries(
      TIME_FIELDS.map((field, position) => [field, times[position] ?? null])
    ) as Omit<TCycleDay, 'cycleDay'>)
  }))

// Null when the times don't make a pattern, such as a night shift that runs into the next day's entry
export const toSuggestedVersion = (
  companyId: string,
  { week }: Pick<TScheduleStretch, 'week'>,
  startDate: string
): TShiftPatternVersionData | null => {
  if (week.every((times) => times.length === 0)) return null
  const result = shiftPatternCreateSchema.safeParse({
    companyId,
    name: 'Horário das batidas',
    kind: 'weekly',
    startDate,
    cycleLength: WEEK_LENGTH,
    ...Object.fromEntries(
      week.flatMap((times, index) =>
        TIME_FIELDS.map((field, position) => [
          getDayTimeFieldName(index + 1, field),
          position < times.length
            ? minutesToTime(times[position] % MINUTES_PER_DAY)
            : ''
        ])
      )
    )
  })
  return result.success ? result.data.version : null
}

const formatWeekdays = (workdays: number[]): string => {
  const groups: number[][] = []
  for (const cycleDay of workdays) {
    const group = groups.at(-1)
    if (group && group.at(-1) === cycleDay - 1) group.push(cycleDay)
    else groups.push([cycleDay])
  }
  return groups
    .map((group) =>
      group.length > 2
        ? `${WEEKDAY_LABELS[group[0] - 1]} a ${WEEKDAY_LABELS[group.at(-1)! - 1]}`
        : group.map((cycleDay) => WEEKDAY_LABELS[cycleDay - 1]).join(', ')
    )
    .join(', ')
}

const getWeekdaysLabel = (days: TCycleDay[]): string =>
  formatWeekdays(
    days.filter((day) => !isDayOff(day)).map((day) => day.cycleDay)
  )

const getName = (days: TCycleDay[], takenNames: string[]): string => {
  const times = getDayTimes(getUsualWorkday({ days })!)
  const baseName = `${getWeekdaysLabel(days)} ${formatCycleTime(times[0])}–${formatCycleTime(times.at(-1)!)}`
  let name = baseName
  for (
    let suffix = 2;
    takenNames.some((taken) => isSameShiftPatternName(taken, name));
    suffix++
  ) {
    name = `${baseName} (${suffix})`
  }
  return name
}

const findSavedPattern = (
  savedPatterns: TShiftPatternWithVersions[],
  key: string,
  startDate: string
): TShiftPatternWithVersions | undefined =>
  savedPatterns.find((shiftPattern) => {
    // The imported links have no end, so a pattern with one can't take them (#293)
    if (shiftPattern.endDate !== null) return false
    const version = selectVersionInEffect(shiftPattern.versions, startDate)
    // The base times aren't the whole schedule of a version with month periods or a monthly rotation (#300)
    return (
      version?.cycleLength === WEEK_LENGTH &&
      version.periods.length === 0 &&
      version.rotationStages < 2 &&
      getDaysKey(version.days) === key
    )
  })

const NO_VARIATION = { endDate: null, rotationStage: null, daysOff: [] }

// The link the week of the report would give, compared with the saved ones
const planReportLink = (
  userLinks: TShiftAssignmentWithPattern[],
  shiftPattern: TShiftPatternWithVersions,
  startDate: string
): ReturnType<typeof planLinkReplacement<TShiftAssignmentWithPattern>> =>
  planLinkReplacement(userLinks, {
    shiftPattern,
    startDate,
    cycleStartDay: getWeeklyCycleDay(1, startDate),
    ...NO_VARIATION
  })

// Employees with the same weekly schedule share one pattern, which the company may rename
export const getShiftPatternsToImport = ({
  companyId,
  reportSchedules,
  matches,
  savedPatterns,
  savedAssignments
}: {
  companyId: string
  reportSchedules: TReportSchedule[]
  matches: TUserMatches
  savedPatterns: TShiftPatternWithVersions[]
  savedAssignments: TShiftAssignmentWithPattern[]
}): {
  shiftPatterns: TImportedShiftPattern[]
  shiftAssignments: TImportedShiftAssignment[]
} => {
  const shiftPatterns: TImportedShiftPattern[] = []
  const shiftAssignments: TImportedShiftAssignment[] = []
  const takenNames = savedPatterns.map(({ name }) => name)

  for (const schedule of reportSchedules) {
    const user = matches.get(schedule.userName)
    if (!user) continue
    const version = toVersion(companyId, schedule)
    if (!version) continue

    const { startDate } = version
    const key = getDaysKey(version.days)
    const cycleStartDay = getWeeklyCycleDay(1, startDate)
    const savedPattern = findSavedPattern(savedPatterns, key, startDate)
    if (savedPattern) {
      const userAssignments = savedAssignments.filter(
        ({ userId }) => userId === user.id
      )
      if (
        !planReportLink(userAssignments, savedPattern, startDate).isUnchanged
      ) {
        shiftAssignments.push({
          userId: user.id,
          startDate,
          cycleStartDay,
          shiftPatternId: savedPattern.id
        })
      }
      continue
    }

    if (shiftPatterns.every((shiftPattern) => shiftPattern.key !== key)) {
      const name = getName(version.days, takenNames)
      takenNames.push(name)
      shiftPatterns.push({ key, name, kind: 'weekly', version })
    }
    shiftAssignments.push({
      userId: user.id,
      startDate,
      cycleStartDay,
      shiftPatternKey: key
    })
  }

  return { shiftPatterns, shiftAssignments }
}

const describeWeek = (days: TCycleDay[]): string[] =>
  groupWorkdays(days).map(({ times, cycleDays }) => {
    const pairs = toPairs(times).map(
      ({ entry, exit }) =>
        `${formatCycleTime(entry)} às ${formatCycleTime(exit)}`
    )
    return `${formatWeekdays(cycleDays)}: ${pairs.join(', ')}`
  })

// The employee who already has a schedule in the period or after it keeps it, since the report only knows the
// current one of the source system (#342)
export const getDefaultScheduleChoice = ({
  hasReportSchedule,
  hasLinks
}: {
  hasReportSchedule: boolean
  hasLinks: boolean
}): TScheduleGroup['defaultChoice'] =>
  hasReportSchedule && !hasLinks ? 'report' : 'keep'

// The id of a stretch is its start, since two of an employee never start on the same day
export const getSuggestionId = ({
  startDate
}: Pick<TScheduleStretch, 'startDate'>): string => startDate

const toSuggestion = (
  companyId: string,
  stretch: TScheduleStretch,
  savedPatterns: TShiftPatternWithVersions[]
): TScheduleSuggestion => {
  const { week, startDate, endDate, weeks, matchedDays, totalDays, isClear } =
    stretch
  return {
    id: getSuggestionId(stretch),
    startDate,
    endDate,
    description: describeWeek(toCycleDays(week)),
    weeks,
    matchedDays,
    totalDays,
    isClear,
    similar: findSimilarPattern(stretch, savedPatterns),
    canCreate: toSuggestedVersion(companyId, stretch, startDate) !== null
  }
}

// The pattern of a period made of the times of the punches: a saved one with the same week, one the import
// already creates or a new one, in effect from the first employee who follows it
export const addSuggestedPattern = ({
  version,
  savedPatterns,
  shiftPatterns
}: {
  version: TShiftPatternVersionData
  savedPatterns: TShiftPatternWithVersions[]
  shiftPatterns: TImportedShiftPattern[]
}): TShiftPatternWithVersions | TImportedShiftPattern => {
  const key = getDaysKey(version.days)
  const savedPattern = findSavedPattern(savedPatterns, key, version.startDate)
  if (savedPattern) return savedPattern
  const planned = shiftPatterns.find((shiftPattern) => shiftPattern.key === key)
  if (planned) {
    if (version.startDate < planned.version.startDate) planned.version = version
    return planned
  }
  const created: TImportedShiftPattern = {
    key,
    name: getName(
      version.days,
      [...savedPatterns, ...shiftPatterns].map(({ name }) => name)
    ),
    kind: 'weekly',
    version
  }
  shiftPatterns.push(created)
  return created
}

export const groupSchedules = ({
  companyId,
  startDate,
  reportSchedules,
  matches,
  savedPatterns,
  savedAssignments,
  adjustedDays,
  workedDays,
  stretches
}: {
  companyId: string
  startDate: string
  reportSchedules: TReportSchedule[]
  matches: TUserMatches
  savedPatterns: TShiftPatternWithVersions[]
  savedAssignments: TShiftAssignmentWithPattern[]
  adjustedDays: Map<string, number>
  // By employee
  workedDays: Map<string, TWorkedDay[]>
  stretches: Map<string, TScheduleStretch[]>
}): TScheduleGroup[] => {
  const groups = new Map<string, TScheduleGroup>()
  for (const [employeeName, user] of matches) {
    const schedule = reportSchedules.find(
      ({ userName }) => userName === employeeName
    )
    const version = schedule ? toVersion(companyId, schedule) : null
    const reportKey = version ? getDaysKey(version.days) : ''
    const links = savedAssignments
      .filter(
        ({ userId, endDate }) =>
          userId === user.id && (endDate === null || endDate >= startDate)
      )
      .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
    const patterns = new Map(
      links.map(({ shiftPattern }) => [shiftPattern.id, shiftPattern.name])
    )
    const savedPattern = version
      ? findSavedPattern(savedPatterns, reportKey, startDate)
      : undefined
    const key = [
      reportKey,
      ...patterns
        .keys()
        .toArray()
        .toSorted((a, b) => a.localeCompare(b))
    ].join('|')
    const group = groups.get(key) ?? {
      key,
      reportSchedule: version ? describeWeek(version.days) : null,
      currentPatterns: patterns
        .values()
        .toArray()
        .toSorted((a, b) => a.localeCompare(b)),
      defaultChoice: getDefaultScheduleChoice({
        hasReportSchedule: version !== null,
        hasLinks: links.length > 0
      }),
      users: []
    }
    group.users.push({
      id: user.id,
      name: user.name,
      links: links.map((link) => ({
        id: link.id,
        shiftPatternId: link.shiftPatternId,
        shiftPatternName: link.shiftPattern.name,
        startDate: link.startDate,
        endDate: link.endDate,
        cycleStartDay: link.cycleStartDay,
        rotationStage: link.rotationStage,
        daysOff: link.daysOff,
        stages: link.stages.map(({ month, stage }) => ({ month, stage })),
        adjustedDays: adjustedDays.get(link.id) ?? 0
      })),
      followsReport:
        savedPattern !== undefined &&
        planReportLink(links, savedPattern, startDate).isUnchanged,
      suggestions: (stretches.get(user.id) ?? []).map((stretch) =>
        toSuggestion(companyId, stretch, savedPatterns)
      ),
      reportMismatch: version
        ? findReportMismatch(
            workedDays.get(user.id) ?? [],
            version.days
              .toSorted((a, b) => a.cycleDay - b.cycleDay)
              .map((day) => getDayTimes(day))
          )
        : null
    })
    groups.set(key, group)
  }
  return groups.values().toArray()
}
