import type { TShiftPatternWithVersions } from '@/infra/database/types'
import {
  getRotationStageCount,
  planLinkReplacement,
  planPeriods,
  splitReplacedLinks
} from '@/models/shift-assignment/utils'
import {
  DAYS_PER_WEEK,
  getWeeklyCycleDay,
  isWeekly,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'
import type {
  TScheduleChoice,
  TScheduleChoiceKind,
  TScheduleGroup,
  TScheduleLink,
  TScheduleSuggestion,
  TScheduleUser
} from '@/models/synchronization/types'

// What the group and an employee pick alike, and what each employee has of their own in the pattern
export type TSchedulePick = {
  kind: TScheduleChoiceKind
  shiftPatternId: string
  startDate: string
}

export type TLinkDetails = {
  cycleStartDay: string
  startWeek: string
  rotationStage: string
  daysOff: string[]
}

// One of the periods of an employee, with the pattern of the app or a new one with the times of a suggestion (#345)
export type TPeriodPick = {
  id: string
  shiftPatternId: string
  suggestionId: string | null
  // The suggestion that filled the period, whatever pattern it has now
  usedSuggestionId?: string
  startDate: string
  endDate: string
  details: TLinkDetails
}

export const DEFAULT_DETAILS: TLinkDetails = {
  cycleStartDay: '',
  startWeek: '1',
  rotationStage: '1',
  daysOff: []
}

export const createPeriod = (startDate: string): TPeriodPick => ({
  id: crypto.randomUUID(),
  shiftPatternId: '',
  suggestionId: null,
  startDate,
  endDate: '',
  details: DEFAULT_DETAILS
})

export const toSuggestedPeriod = (
  suggestion: TScheduleSuggestion
): TPeriodPick => {
  const { id, startDate, similar, canCreate } = suggestion
  return {
    id: crypto.randomUUID(),
    shiftPatternId: similar?.shiftPatternId ?? '',
    suggestionId: !similar && canCreate ? id : null,
    usedSuggestionId: id,
    startDate,
    endDate: suggestion.endDate ?? '',
    details: {
      ...DEFAULT_DETAILS,
      daysOff: similar ? similar.daysOff.map(String) : []
    }
  }
}

export const getDefaultPick = (
  group: TScheduleGroup,
  startDate: string
): TSchedulePick => ({
  kind: group.defaultChoice,
  shiftPatternId: '',
  startDate
})

// The weeks, the cycle days and the stages the start of a link chooses from
export const getStartOptions = (
  shiftPattern: TShiftPatternWithVersions,
  startDate: string
): {
  version: ReturnType<typeof selectVersionInEffect>
  weeks: number
  stages: number
} => {
  const version = selectVersionInEffect(shiftPattern.versions, startDate)
  return {
    version,
    weeks:
      version && isWeekly(shiftPattern)
        ? version.cycleLength / DAYS_PER_WEEK
        : 0,
    stages: getRotationStageCount(shiftPattern)
  }
}

// Another start may fall in a version with a shorter cycle, which doesn't have the week or the day picked
export const fitDetails = (
  details: TLinkDetails,
  shiftPattern: TShiftPatternWithVersions | undefined,
  startDate: string
): TLinkDetails => {
  if (!shiftPattern) return details
  const { version, weeks } = getStartOptions(shiftPattern, startDate)
  return {
    ...details,
    startWeek: Number(details.startWeek) > weeks ? '1' : details.startWeek,
    cycleStartDay:
      Number(details.cycleStartDay) > (version?.cycleLength ?? 0)
        ? ''
        : details.cycleStartDay
  }
}

export const getCycleStartDay = (
  shiftPattern: TShiftPatternWithVersions,
  startDate: string,
  { cycleStartDay, startWeek }: TLinkDetails
): number | null => {
  if (!startDate) return null
  if (isWeekly(shiftPattern)) {
    return getWeeklyCycleDay(Number(startWeek), startDate)
  }
  return cycleStartDay ? Number(cycleStartDay) : null
}

const toPeriodChoice = ({
  shiftPatternId,
  suggestionId,
  startDate,
  endDate,
  details
}: TPeriodPick): Extract<
  TScheduleChoice,
  { kind: 'periods' }
>['periods'][number] =>
  suggestionId === null
    ? { source: 'pattern', shiftPatternId, startDate, endDate, ...details }
    : { source: 'punches', suggestionId, startDate, endDate }

export const toScheduleChoice = (
  { kind, shiftPatternId, startDate }: TSchedulePick,
  { cycleStartDay, startWeek, rotationStage, daysOff }: TLinkDetails,
  periods: TPeriodPick[]
): TScheduleChoice => {
  if (kind === 'periods') {
    return { kind, periods: periods.map((period) => toPeriodChoice(period)) }
  }
  return kind === 'pattern'
    ? {
        kind,
        shiftPatternId,
        startDate,
        cycleStartDay,
        startWeek,
        rotationStage,
        daysOff
      }
    : { kind }
}

type TReplacedLinks = {
  ended: TScheduleLink[]
  // What is left of the links the periods cut
  changed: (TScheduleLink & {
    pieces: { startDate: string; endDate: string | null }[]
  })[]
  removed: TScheduleLink[]
}

const NOTHING_REPLACED: TReplacedLinks = { ended: [], changed: [], removed: [] }

const getPeriodLinks = (
  user: TScheduleUser,
  periods: TPeriodPick[],
  shiftPatterns: TShiftPatternWithVersions[]
): TReplacedLinks => {
  const findPattern = (id: string): TShiftPatternWithVersions | undefined =>
    shiftPatterns.find((shiftPattern) => shiftPattern.id === id)
  const { changed, removed } = planPeriods(
    user.links.flatMap((link) => {
      const shiftPattern = findPattern(link.shiftPatternId)
      return shiftPattern ? { ...link, shiftPattern } : []
    }),
    periods
      .filter(({ startDate }) => startDate !== '')
      .map((period) => {
        const { startDate, details, suggestionId } = period
        const shiftPattern =
          suggestionId === null ? findPattern(period.shiftPatternId) : undefined
        const endDate = period.endDate || (shiftPattern?.endDate ?? null)
        const cycleStartDay =
          shiftPattern && getCycleStartDay(shiftPattern, startDate, details)
        return {
          startDate,
          endDate,
          link:
            shiftPattern && cycleStartDay
              ? {
                  shiftPattern,
                  startDate,
                  endDate,
                  cycleStartDay,
                  rotationStage: Number(details.rotationStage),
                  daysOff: details.daysOff.map(Number)
                }
              : null
        }
      })
  )
  return {
    ended: [],
    changed: changed.map(({ link, pieces }) => ({ ...link, pieces })),
    removed
  }
}

export const getReplacedLinks = ({
  user,
  pick,
  details,
  periods,
  shiftPatterns,
  periodStart
}: {
  user: TScheduleUser
  pick: TSchedulePick
  details: TLinkDetails
  periods: TPeriodPick[]
  shiftPatterns: TShiftPatternWithVersions[]
  periodStart: string
}): TReplacedLinks => {
  if (pick.kind === 'keep') return NOTHING_REPLACED
  if (pick.kind === 'periods') {
    return getPeriodLinks(user, periods, shiftPatterns)
  }
  if (pick.kind === 'report') {
    return user.followsReport
      ? NOTHING_REPLACED
      : {
          ...NOTHING_REPLACED,
          ...splitReplacedLinks(user.links, periodStart)
        }
  }
  const { startDate } = pick
  const shiftPattern = shiftPatterns.find(
    ({ id }) => id === pick.shiftPatternId
  )
  if (!shiftPattern || !startDate) return NOTHING_REPLACED
  const cycleStartDay = getCycleStartDay(shiftPattern, startDate, details)
  if (cycleStartDay === null) {
    return {
      ...NOTHING_REPLACED,
      ...splitReplacedLinks(user.links, startDate)
    }
  }
  const { ended, removed } = planLinkReplacement(user.links, {
    shiftPattern,
    startDate,
    endDate: shiftPattern.endDate,
    cycleStartDay,
    rotationStage: Number(details.rotationStage),
    daysOff: details.daysOff.map(Number)
  })
  return { ended, changed: [], removed }
}
