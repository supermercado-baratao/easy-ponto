import type {
  RestRule,
  RestRuleConstraint,
  ShiftAdjustment,
  ShiftAssignment,
  TRestRuleWithRelations
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  findRestrictionBreaks,
  getOffDays,
  toRestRestrictionSummary,
  type TRestOffDays,
  type TRestRestrictionInput,
  type TRestRestrictionSummary
} from '@/models/rest-restriction/utils'
import {
  getDayOffWorkday,
  isInEffect,
  resolveDays,
  type THolidayOffCheck,
  type TResolvedDay,
  type TShiftAdjustmentInput,
  type TShiftAssignmentInput
} from '@/models/shift-assignment/utils'
import { getNormalMinutes } from '@/models/shift-pattern/utils'

export const REST_CONSTRAINTS = [
  'same-month',
  'blocked-weekdays',
  'no-holiday',
  'same-load',
  'no-consecutive'
] as const

export type TRestConstraint = (typeof REST_CONSTRAINTS)[number]

// `handleFormAction` turns the FormData into a flat object, so each constraint is a pair of fields,
// `<name>Level` and `<name>Position`
export const REST_CONSTRAINT_FIELD_NAMES = {
  'same-month': 'sameMonth',
  'blocked-weekdays': 'blockedWeekdays',
  'no-holiday': 'noHoliday',
  'same-load': 'sameLoad',
  'no-consecutive': 'noConsecutive'
} as const satisfies Record<TRestConstraint, string>

type TRestConstraintFieldName =
  (typeof REST_CONSTRAINT_FIELD_NAMES)[TRestConstraint]

export type TRestConstraintField =
  `${TRestConstraintFieldName}Level` | `${TRestConstraintFieldName}Position`

export const REST_CONSTRAINT_LEVELS = ['required', 'preferred'] as const

export type TRestConstraintLevel = (typeof REST_CONSTRAINT_LEVELS)[number]

export const HOLIDAY_REST_POLICIES = ['always', 'window', 'never'] as const

export type THolidayRestPolicy = (typeof HOLIDAY_REST_POLICIES)[number]

export const TARGET_CHOICES = ['distance', 'fewest-off'] as const

export type TTargetChoice = (typeof TARGET_CHOICES)[number]

export const MAX_REST_DISTANCE = 30

export const MAX_WINDOW_DAY = 31

export type TRestRuleInput = Pick<
  RestRule,
  | 'id'
  | 'name'
  | 'windowStartDay'
  | 'windowEndDay'
  | 'distances'
  | 'blockedWeekdays'
  | 'holidayRest'
  | 'keptWeekdays'
  | 'targetChoice'
> & {
  shiftPatternIds: string[]
  excludedUserIds: string[]
  constraints: Pick<RestRuleConstraint, 'constraint' | 'level' | 'position'>[]
}

export const toRestRuleInput = ({
  shiftPatterns,
  constraints,
  excludedUsers,
  ...rule
}: TRestRuleWithRelations): TRestRuleInput => ({
  ...rule,
  shiftPatternIds: shiftPatterns.map(({ shiftPatternId }) => shiftPatternId),
  excludedUserIds: excludedUsers.map(({ userId }) => userId),
  constraints
})

export type TRestUserDays = {
  userId: string
  assignments: (TShiftAssignmentInput &
    Pick<ShiftAssignment, 'shiftPatternId'>)[]
  days: TResolvedDay[]
  // The days right before and after the period, so a day off on its first or last day sees its neighbor
  adjacentDays?: TResolvedDay[]
}

// A day off on a holiday that doesn't count as the rest keeps the holiday, so nothing is worked in its place
export type TRestMoveReason = 'outside-window' | 'holiday'

export type TRestMove = {
  userId: string
  ruleId: string
  ruleName: string
  shiftAssignmentId: string
  date: string
  reason: TRestMoveReason
  target: string | null
  unmetConstraints: TRestConstraint[]
  brokenRestrictions: TRestRestrictionSummary[]
}

export type TRuleAdjustment = {
  userId: string
  date: string
  kind: 'work' | 'off'
  shiftAssignmentId: string | null
}

const DATE_FORMAT = 'YYYY-MM-DD'

// The rests are generated a month at a time, so the next month is the furthest a user plans
export const getRestPlanningFinalDate = (today: string): string =>
  dayjs(today).add(1, 'month').endOf('month').format(DATE_FORMAT)

export const isInWindow = (
  {
    windowStartDay,
    windowEndDay
  }: Pick<RestRule, 'windowStartDay' | 'windowEndDay'>,
  date: string
): boolean => {
  const day = dayjs(date)
  const lastDay = Math.min(windowEndDay, day.daysInMonth())
  return windowStartDay <= day.date() && day.date() <= lastDay
}

const findRuleOfDay = (
  rules: TRestRuleInput[],
  { userId, assignments }: Pick<TRestUserDays, 'userId' | 'assignments'>,
  date: string
): { rule: TRestRuleInput; assignment: TShiftAssignmentInput } | null => {
  for (const assignment of assignments) {
    if (!isInEffect(assignment, date)) continue
    const rule = rules.find(
      ({ shiftPatternIds, excludedUserIds }) =>
        shiftPatternIds.includes(assignment.shiftPatternId) &&
        !excludedUserIds.includes(userId)
    )
    if (rule) return { rule, assignment }
  }
  return null
}

// CLT, art. 59-A, parágrafo único: the pay of a 12x36 covers the holidays, so the day is one of the
// schedule like any other (#194)
const isUncoveredHoliday = (
  {
    date,
    compensatedHolidays
  }: Pick<TResolvedDay, 'date' | 'compensatedHolidays'>,
  isHoliday: (date: string) => boolean
): boolean => !compensatedHolidays && isHoliday(date)

const isKeptWeekday = (
  { keptWeekdays }: Pick<TRestRuleInput, 'keptWeekdays'>,
  date: string
): boolean => keptWeekdays.includes(dayjs(date).day())

export const getRestMoveReason = (
  day: TResolvedDay,
  rule: Pick<
    TRestRuleInput,
    'windowStartDay' | 'windowEndDay' | 'holidayRest' | 'keptWeekdays'
  >,
  isHoliday: boolean
): TRestMoveReason | null => {
  if (
    day.kind !== 'off' ||
    day.adjusted ||
    day.holidayOff ||
    isKeptWeekday(rule, day.date)
  ) {
    return null
  }
  const inWindow = isInWindow(rule, day.date)
  if (!isHoliday) return inWindow ? null : 'outside-window'
  if (rule.holidayRest === 'always') return null
  if (inWindow && rule.holidayRest === 'window') return null
  return 'holiday'
}

// The loads are the normal ones, so the planned overtime of the times doesn't tell two days apart (#300)
const getUsualLoad = (
  assignment: TShiftAssignmentInput,
  date: string
): number | null => {
  const workday = getDayOffWorkday(assignment, date)
  return workday ? getNormalMinutes(workday) : null
}

// The day before the window moves forward and the day after it moves back, so the first try stays in the
// month; the other direction comes next at the same distance
const getCandidateDates = (rule: TRestRuleInput, date: string): string[] => {
  const day = dayjs(date)
  const direction = day.date() > rule.windowEndDay ? -1 : 1
  return rule.distances.flatMap((distance) => [
    day.add(distance * direction, 'day').format(DATE_FORMAT),
    day.subtract(distance * direction, 'day').format(DATE_FORMAT)
  ])
}

// A day off still to be moved counts as one, since it may end up without a target. The one being moved
// is worked, unless it is on a holiday, which stays off
const isNextToDayOff = (
  candidateDate: string,
  {
    rule,
    date,
    reason,
    isOff
  }: {
    rule: TRestRuleInput
    date: string
    reason: TRestMoveReason
    isOff: (date: string) => boolean
  }
): boolean =>
  [-1, 1]
    .map((days) => dayjs(candidateDate).add(days, 'day').format(DATE_FORMAT))
    .some(
      (neighbor) =>
        isOff(neighbor) &&
        !isKeptWeekday(rule, neighbor) &&
        (neighbor !== date || reason === 'holiday')
    )

const meetsConstraint = (
  constraint: TRestConstraint,
  {
    rule,
    date,
    reason,
    candidate,
    isHoliday,
    isOff,
    expectedLoad
  }: {
    rule: TRestRuleInput
    date: string
    reason: TRestMoveReason
    candidate: TResolvedDay
    isHoliday: (date: string) => boolean
    isOff: (date: string) => boolean
    expectedLoad: number | null
  }
): boolean => {
  switch (constraint) {
    case 'same-month': {
      return candidate.date.slice(0, 7) === date.slice(0, 7)
    }
    case 'blocked-weekdays': {
      return !rule.blockedWeekdays.includes(dayjs(candidate.date).day())
    }
    case 'no-holiday': {
      return !isUncoveredHoliday(candidate, isHoliday)
    }
    case 'same-load': {
      return expectedLoad === null || candidate.normalMinutes === expectedLoad
    }
    case 'no-consecutive': {
      return !isNextToDayOff(candidate.date, { rule, date, reason, isOff })
    }
  }
}

// The preferred constraint of the lowest position yields first, so the higher positions weigh more
const getPreferredConstraints = (rule: TRestRuleInput): TRestConstraint[] =>
  rule.constraints
    .filter(({ level }) => level === 'preferred')
    .toSorted((a, b) => (b.position ?? 0) - (a.position ?? 0))
    .map(({ constraint }) => constraint as TRestConstraint)

const getRequiredConstraints = (rule: TRestRuleInput): TRestConstraint[] =>
  rule.constraints
    .filter(({ level }) => level === 'required')
    .map(({ constraint }) => constraint as TRestConstraint)

const compareSatisfaction = (a: boolean[], b: boolean[]): number => {
  for (const [index, satisfied] of a.entries()) {
    if (satisfied !== b[index]) return satisfied ? -1 : 1
  }
  return 0
}

const findTarget = ({
  userId,
  rule,
  date,
  reason,
  assignment,
  daysByDate,
  adjacentOffDates,
  takenDates,
  offDays,
  restrictions,
  isHoliday
}: {
  userId: string
  rule: TRestRuleInput
  date: string
  reason: TRestMoveReason
  assignment: TShiftAssignmentInput
  daysByDate: Map<string, TResolvedDay>
  adjacentOffDates: Set<string>
  takenDates: Set<string>
  offDays: TRestOffDays
  restrictions: TRestRestrictionInput[]
  isHoliday: (date: string) => boolean
}): Pick<TRestMove, 'target' | 'unmetConstraints' | 'brokenRestrictions'> => {
  // On a holiday nothing is worked in place of the day off, so there is no load to keep
  const expectedLoad =
    reason === 'holiday' ? null : getUsualLoad(assignment, date)
  const required = getRequiredConstraints(rule)
  const preferred = getPreferredConstraints(rule)
  const candidates: {
    date: string
    broken: TRestRestrictionInput[]
    satisfaction: boolean[]
    offCount: number
  }[] = []
  const isOff = (day: string): boolean =>
    adjacentOffDates.has(day) || (offDays.get(day)?.has(userId) ?? false)
  for (const candidateDate of getCandidateDates(rule, date)) {
    const candidate = daysByDate.get(candidateDate)
    if (
      !candidate ||
      candidate.kind !== 'work' ||
      candidate.adjusted ||
      takenDates.has(candidateDate) ||
      !isInWindow(rule, candidateDate)
    )
      continue
    const context = {
      rule,
      date,
      reason,
      candidate,
      isHoliday,
      isOff,
      expectedLoad
    }
    if (required.some((constraint) => !meetsConstraint(constraint, context)))
      continue
    const broken = findRestrictionBreaks({
      restrictions,
      offDays,
      userId,
      date: candidateDate
    })
    if (broken.some(({ level }) => level === 'required')) continue
    candidates.push({
      date: candidateDate,
      broken,
      satisfaction: preferred.map((constraint) =>
        meetsConstraint(constraint, context)
      ),
      offCount: offDays.get(candidateDate)?.size ?? 0
    })
  }
  // A restriction between employees weighs more than the preferred constraints of the rule, since it
  // keeps the store staffed (#118). The sort is stable, so the order of the distances breaks a tie
  const [best] = candidates.toSorted(
    (a, b) =>
      a.broken.length - b.broken.length ||
      compareSatisfaction(a.satisfaction, b.satisfaction) ||
      (rule.targetChoice === 'fewest-off' ? a.offCount - b.offCount : 0)
  )
  if (!best) {
    return { target: null, unmetConstraints: [], brokenRestrictions: [] }
  }
  return {
    target: best.date,
    unmetConstraints: preferred.filter(
      (_constraint, index) => best.satisfaction[index] === false
    ),
    brokenRestrictions: best.broken.map((restriction) =>
      toRestRestrictionSummary(restriction)
    )
  }
}

// The days of every employee go in a single chronological pass, so a day off moved earlier counts in the
// restrictions of the ones moved after it
export const findRestMoves = ({
  rules,
  users,
  restrictions = [],
  isHoliday
}: {
  rules: TRestRuleInput[]
  users: TRestUserDays[]
  restrictions?: TRestRestrictionInput[]
  isHoliday: (date: string) => boolean
}): TRestMove[] => {
  const offDays = getOffDays(users)
  const states = users.map((user) => ({
    user,
    daysByDate: new Map(user.days.map((day) => [day.date, day])),
    adjacentOffDates: new Set(
      user.adjacentDays
        ?.filter(({ kind, holidayOff }) => kind === 'off' && !holidayOff)
        .map(({ date }) => date)
    ),
    takenDates: new Set<string>()
  }))
  const entries = states
    .flatMap((state, order) =>
      state.user.days.map((day) => ({ state, day, order }))
    )
    .toSorted(
      (a, b) => a.day.date.localeCompare(b.day.date) || a.order - b.order
    )
  const moves: TRestMove[] = []
  for (const {
    state: { user, daysByDate, adjacentOffDates, takenDates },
    day
  } of entries) {
    const match = findRuleOfDay(rules, user, day.date)
    if (!match) continue
    const { rule, assignment } = match
    const reason = getRestMoveReason(
      day,
      rule,
      isUncoveredHoliday(day, isHoliday)
    )
    if (!reason) continue
    const result = findTarget({
      userId: user.userId,
      rule,
      date: day.date,
      reason,
      assignment,
      daysByDate,
      adjacentOffDates,
      takenDates,
      offDays,
      restrictions,
      isHoliday
    })
    if (result.target) {
      takenDates.add(result.target)
      if (reason !== 'holiday') offDays.get(day.date)?.delete(user.userId)
      const off = offDays.get(result.target) ?? new Set<string>()
      off.add(user.userId)
      offDays.set(result.target, off)
    }
    moves.push({
      userId: user.userId,
      ruleId: rule.id,
      ruleName: rule.name,
      shiftAssignmentId: assignment.id,
      date: day.date,
      reason,
      ...result
    })
  }
  return moves
}

// The day off left on a holiday is also saved, so it counts as handled and leaves the pending items
export const toRuleAdjustments = (moves: TRestMove[]): TRuleAdjustment[] =>
  moves.flatMap(({ userId, date, reason, target, shiftAssignmentId }) =>
    target
      ? [
          reason === 'holiday'
            ? { userId, date, kind: 'off' as const, shiftAssignmentId: null }
            : { userId, date, kind: 'work' as const, shiftAssignmentId },
          {
            userId,
            date: target,
            kind: 'off' as const,
            shiftAssignmentId: null
          }
        ]
      : []
  )

type TRestAssignment = TRestUserDays['assignments'][number]

export type TRestPlanUserInput<T extends TRestAssignment = TRestAssignment> = {
  userId: string
  assignments: T[]
  adjustments: (TShiftAdjustmentInput & Pick<ShiftAdjustment, 'origin'>)[]
}

export type TRestPlanUser<T extends TRestAssignment = TRestAssignment> = {
  userId: string
  assignments: T[]
  baseDays: TResolvedDay[]
  days: TResolvedDay[]
}

export type TRestMonthPlan<T extends TRestAssignment = TRestAssignment> = {
  users: TRestPlanUser<T>[]
  moves: TRestMove[]
  adjustments: TRuleAdjustment[]
  upToDate: boolean
}

const toAdjustmentInput = ({
  date,
  kind,
  shiftAssignmentId
}: TRuleAdjustment): TShiftAdjustmentInput => ({
  date,
  kind,
  shiftAssignmentId,
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
})

const getAdjustmentKey = ({
  date,
  kind,
  shiftAssignmentId
}: Pick<
  TShiftAdjustmentInput,
  'date' | 'kind' | 'shiftAssignmentId'
>): string => `${date}|${kind}|${String(shiftAssignmentId)}`

const isSameAdjustments = (
  a: Pick<TShiftAdjustmentInput, 'date' | 'kind' | 'shiftAssignmentId'>[],
  b: Pick<TShiftAdjustmentInput, 'date' | 'kind' | 'shiftAssignmentId'>[]
): boolean => {
  const keys = new Set(a.map((adjustment) => getAdjustmentKey(adjustment)))
  return (
    a.length === b.length &&
    b.every((adjustment) => keys.has(getAdjustmentKey(adjustment)))
  )
}

// The day before takes every saved adjustment and the day after only the manual ones: a month depends on
// the generated one before it and never on the one after, or each would put the other out of date
const resolveAdjacentDays = <T extends TRestAssignment>({
  initialDate,
  finalDate,
  assignments,
  adjustments,
  isHolidayOff
}: Pick<TRestPlanUserInput<T>, 'assignments' | 'adjustments'> & {
  initialDate: string
  finalDate: string
  isHolidayOff: THolidayOffCheck
}): TResolvedDay[] => {
  const before = dayjs(initialDate).subtract(1, 'day').format(DATE_FORMAT)
  const after = dayjs(finalDate).add(1, 'day').format(DATE_FORMAT)
  return [
    ...resolveDays({
      initialDate: before,
      finalDate: before,
      assignments,
      adjustments,
      isHolidayOff
    }),
    ...resolveDays({
      initialDate: after,
      finalDate: after,
      assignments,
      adjustments: adjustments.filter(({ origin }) => origin !== 'rule'),
      isHolidayOff
    })
  ]
}

// The adjustments may include the ones of the day before and of the day after the month. The base days hold
// only the manual adjustments, the ones `generate` keeps, and the days add the adjustments it saves, so the
// plan is the one generating the month leaves
export const planRestMonth = <T extends TRestAssignment>({
  rules,
  restrictions,
  isHoliday,
  isHolidayOff,
  initialDate,
  finalDate,
  users
}: {
  rules: TRestRuleInput[]
  restrictions: TRestRestrictionInput[]
  isHoliday: (date: string) => boolean
  isHolidayOff: THolidayOffCheck
  initialDate: string
  finalDate: string
  users: TRestPlanUserInput<T>[]
}): TRestMonthPlan<T> => {
  const prepared = users.map(({ userId, assignments, ...user }) => {
    const adjustments = user.adjustments.filter(
      ({ date }) => date >= initialDate && date <= finalDate
    )
    const manual = adjustments.filter(({ origin }) => origin !== 'rule')
    return {
      userId,
      assignments,
      manual,
      saved: adjustments.filter(({ origin }) => origin === 'rule'),
      baseDays: resolveDays({
        initialDate,
        finalDate,
        assignments,
        adjustments: manual,
        isHolidayOff
      }),
      adjacentDays: resolveAdjacentDays({
        initialDate,
        finalDate,
        assignments,
        adjustments: user.adjustments,
        isHolidayOff
      })
    }
  })
  const moves = findRestMoves({
    rules,
    restrictions,
    isHoliday,
    users: prepared.map(({ userId, assignments, baseDays, adjacentDays }) => ({
      userId,
      assignments,
      days: baseDays,
      adjacentDays
    }))
  })
  const adjustments = toRuleAdjustments(moves)
  const planned = prepared.map(
    ({ userId, assignments, manual, saved, baseDays }) => {
      const manualDates = new Set(manual.map(({ date }) => date))
      const own = adjustments.filter(
        (adjustment) =>
          adjustment.userId === userId && !manualDates.has(adjustment.date)
      )
      return {
        upToDate: isSameAdjustments(own, saved),
        user: {
          userId,
          assignments,
          baseDays,
          days: resolveDays({
            initialDate,
            finalDate,
            assignments,
            adjustments: [
              ...manual,
              ...own.map((adjustment) => toAdjustmentInput(adjustment))
            ],
            isHolidayOff
          })
        }
      }
    }
  )
  return {
    users: planned.map(({ user }) => user),
    moves,
    adjustments,
    upToDate: planned.every(({ upToDate }) => upToDate)
  }
}

export const findUnmovedRests = ({
  rules,
  users,
  isHoliday
}: {
  rules: TRestRuleInput[]
  users: TRestUserDays[]
  isHoliday: (date: string) => boolean
}): { userId: string; date: string; ruleName: string }[] =>
  users.flatMap(({ userId, assignments, days }) =>
    days
      .map((day) => ({
        day,
        match: findRuleOfDay(rules, { userId, assignments }, day.date)
      }))
      .filter(
        ({ day, match }) =>
          match &&
          getRestMoveReason(day, match.rule, isUncoveredHoliday(day, isHoliday))
      )
      .map(({ day, match }) => ({
        userId,
        date: day.date,
        ruleName: match!.rule.name
      }))
  )

export const isSameRestRuleName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase()
