import { createHash } from 'node:crypto'

import { z } from 'zod'

import type {
  HoursBankClosing,
  Justification,
  JustificationCodeMapping,
  JustificationType,
  PunchReason,
  PunchReasonMapping,
  PunchRecord,
  TInputData,
  TShiftAssignmentWithPattern,
  TShiftPatternWithVersions,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import { updateSchema as companyUpdateSchema } from '@/models/company/schema'
import { holidayModel } from '@/models/holiday/model'
import { findHolidayOnDate } from '@/models/holiday/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { buildJustificationEvent } from '@/models/justification/model'
import { createSchema as justificationCreateSchema } from '@/models/justification/schema'
import { justificationTypeModel } from '@/models/justification-type/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import {
  allowsTreatment,
  type TPunchTreatment
} from '@/models/punch-reason/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import { createIncludedSchema } from '@/models/punch-record/schema'
import type {
  TPunchRecordDay,
  TPunchRecordEventData
} from '@/models/punch-record/types'
import {
  getMinutesFromDate,
  getSurroundingPeriod,
  groupByDay,
  isIncluded
} from '@/models/punch-record/utils'
import {
  buildAssignmentEvent,
  shiftAssignmentModel
} from '@/models/shift-assignment/model'
import {
  findOverlappingPeriods,
  planLinkReplacement,
  planPeriods,
  splitReplacedLinks,
  type TLinkPiece,
  type TNewLink,
  type TPeriodsPlan,
  type TShiftAssignmentInput
} from '@/models/shift-assignment/utils'
import {
  buildShiftPatternEvent,
  shiftPatternModel
} from '@/models/shift-pattern/model'
import { getWeeklyCycleDay } from '@/models/shift-pattern/utils'
import { timeCardReportModel } from '@/models/time-card-report/model'
import type {
  TReportJustification,
  TReportPeriod,
  TReportPunchRecord,
  TReportSchedule,
  TTimeCardReportFormat
} from '@/models/time-card-report/types'
import { buildUserEvent, userModel } from '@/models/user/model'
import { formatAdmissionDate } from '@/models/user/utils'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { justificationCodeMappingRepository } from '@/repositories/justification-code-mapping-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchReasonMappingRepository } from '@/repositories/punch-reason-mapping-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { synchronizationRepository } from '@/repositories/synchronization-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'

import { ImportReviewOutdatedError } from '../errors'
import { importFileSchema } from '../schema'
import type {
  TCheckedPunch,
  TCodeResolutions,
  TCodeUse,
  TFileReview,
  TFileSynchronizationParams,
  TImportReview,
  TMotiveResolutions,
  TPunchCheck,
  TReportMotive,
  TReviewJustification,
  TReviewLink,
  TScheduleGroup,
  TUnresolvedImport
} from '../types'
import {
  getImportedSchedule,
  planJustifications,
  type TCorrection,
  type TPlannedItem
} from './justifications'
import {
  applyPunchChoices,
  findClockGaps,
  findNearbyTimes,
  getPunchDate,
  getPunchId,
  isEmptyCheck,
  isOddDay,
  mergePunches,
  splitClosedPunches,
  type TCheckedPlan
} from './punch-check'
import {
  collectMotives,
  getDisregardedMotive,
  getImportedPunchReason,
  getIncludedMotive,
  getMotiveKey,
  getUsersToUpdate,
  matchUsers,
  planPunchRecords,
  resolveMotives,
  type TUserMatches
} from './report'
import {
  findScheduleStretches,
  type TScheduleStretch,
  type TWorkedDay
} from './schedule-suggestion'
import {
  addSuggestedPattern,
  getShiftPatternsToImport,
  getSuggestionId,
  groupSchedules,
  type TImportedShiftPattern,
  toSuggestedVersion
} from './shift-pattern'

type TResolvedCodes = {
  typesByCode: Map<string, Pick<JustificationType, 'id'>>
  codeMappings: TInputData<JustificationCodeMapping>[]
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name' | 'effect'>[]
}

const MAX_CODE_EXAMPLES = 3

const countCodeUses = (
  justifications: {
    userName: string
    code: string
    startDate: string
    endDate: string
  }[],
  codes: string[]
): Record<string, TCodeUse> =>
  Object.fromEntries(
    codes.map((code) => {
      const days = justifications
        .filter((justification) => justification.code === code)
        .flatMap(({ userName, ...period }) =>
          listDates(period).map((date) => ({ name: userName, date }))
        )
      return [
        code,
        { days: days.length, examples: days.slice(0, MAX_CODE_EXAMPLES) }
      ]
    })
  )

// A code is resolved by the user's choice in this import, then by the choice of an earlier one,
// then by a type named like the code. The choices are saved, so each code is asked only once (#98)
const resolveCodes = async ({
  codes,
  format,
  companyId,
  resolutions
}: {
  codes: string[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: TCodeResolutions
}): Promise<TResolvedCodes> => {
  const [savedTypes, mappings] = await Promise.all([
    justificationTypeModel.findManyByCompanyId(companyId),
    justificationCodeMappingRepository.findManyByFormat({ companyId, format })
  ])
  const savedTypesById = new Map(savedTypes.map((type) => [type.id, type]))
  // A report code spelled exactly like a type name needs no question, so the match is case-sensitive like the codes (FOLGA is not Folga)
  const savedTypesByName = new Map(savedTypes.map((type) => [type.name, type]))
  const mappedTypeIds = new Map(
    mappings.map(({ code, typeId }) => [code, typeId])
  )
  const findSavedType = (code: string): JustificationType | undefined => {
    const typeId = mappedTypeIds.get(code)
    return typeId ? savedTypesById.get(typeId) : savedTypesByName.get(code)
  }

  const typesByCode: TResolvedCodes['typesByCode'] = new Map()
  const codeMappings: TResolvedCodes['codeMappings'] = []
  const unknownCodes: string[] = []
  for (const code of codes) {
    const typeId = resolutions[code]
    if (!typeId) {
      const type = findSavedType(code)
      if (type) typesByCode.set(code, type)
      else unknownCodes.push(code)
      continue
    }
    const type = savedTypesById.get(typeId)
    if (!type) {
      throw new NotFoundError({
        message: 'O tipo de justificativa não foi encontrado.',
        cause: `JustificationType ${typeId} not found in company ${companyId}`
      })
    }
    typesByCode.set(code, type)
    codeMappings.push({ companyId, format, code, typeId })
  }
  return {
    typesByCode,
    codeMappings,
    unknownCodes,
    types: savedTypes.map(({ id, name, effect }) => ({ id, name, effect }))
  }
}

// The report's motives become the company's reasons the same way the codes become types, so each
// motive is asked only once (#67)
const resolvePunchReasons = async ({
  motives,
  format,
  companyId,
  resolutions
}: {
  motives: TReportMotive[]
  format: TTimeCardReportFormat
  companyId: string
  resolutions: TMotiveResolutions
}): Promise<
  ReturnType<typeof resolveMotives> & {
    reasons: PunchReason[]
    reasonMappings: TInputData<PunchReasonMapping>[]
  }
> => {
  const [reasons, mappings] = await Promise.all([
    punchReasonModel.findManyByCompanyId(companyId),
    punchReasonMappingRepository.findManyByFormat({ companyId, format })
  ])
  const chosenIds = Object.values(resolutions).flatMap((ids) =>
    Object.values(ids ?? {})
  )
  const missingId = chosenIds.find((id) =>
    reasons.every((reason) => reason.id !== id)
  )
  if (missingId) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${missingId} not found in company ${companyId}`
    )
  }
  const resolved = resolveMotives({ motives, reasons, mappings, resolutions })
  return {
    ...resolved,
    reasons,
    reasonMappings: resolved.chosen.map(({ treatment, motive, reasonId }) => ({
      companyId,
      format,
      treatment,
      motive,
      reasonId
    }))
  }
}

const findUnknownHolidays = async (
  companyId: string,
  dates: string[]
): Promise<string[]> => {
  if (dates.length === 0) return []
  const holidays = await holidayModel.findManyByCompanyId(companyId)
  return dates.filter((date) => !findHolidayOnDate(date, holidays))
}

const toCompanyUpdate = ({
  id,
  registration = null
}: z.infer<typeof companyUpdateSchema>): {
  id: string
  registration: string | null
} => ({ id, registration })

type TValidChoices = z.infer<typeof importFileSchema>['scheduleChoices']

type TPlannedLinkData = Pick<
  TShiftAssignmentWithPattern,
  | 'userId'
  | 'startDate'
  | 'endDate'
  | 'cycleStartDay'
  | 'rotationStage'
  | 'daysOff'
> &
  ({ shiftPatternId: string } | { shiftPatternKey: string })

type TPlannedLink = {
  user: User
  shiftPatternName: string
  data: TPlannedLinkData
  ended: TShiftAssignmentWithPattern[]
  removed: TShiftAssignmentWithPattern[]
}

type TPlannedPeriod = Pick<
  TShiftAssignmentWithPattern,
  'startDate' | 'endDate'
> & {
  link: TNewLink | null
  data: TPlannedLinkData
  shiftPattern: TShiftPatternWithVersions | TImportedShiftPattern
}

type TPlannedPeriods = {
  user: User
  plan: TPeriodsPlan<TShiftAssignmentWithPattern, TPlannedPeriod>
}

// Each error keeps the employee it belongs to, since every employee may have a pattern of their own
const resolveChosenLink = (
  userId: string,
  choice: Omit<Extract<TValidChoices[string], { kind: 'pattern' }>, 'kind'> & {
    endDate?: string | null
  },
  savedPatterns: TShiftPatternWithVersions[],
  basePath: PropertyKey[] = []
): {
  shiftPattern: TShiftPatternWithVersions
  startDate: string
  endDate: string | null
  cycleStartDay: number
  rotationStage: number | null
  daysOff: number[]
} => {
  const shiftPattern = savedPatterns.find(
    ({ id }) => id === choice.shiftPatternId
  )
  const toUserPath = (path: PropertyKey[]): PropertyKey[] => [
    'scheduleChoices',
    userId,
    ...basePath,
    ...path
  ]
  if (!shiftPattern) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: toUserPath(['shiftPatternId']),
        message: 'A escala não foi encontrada',
        input: choice.shiftPatternId
      }
    ])
  }
  const { startDate, daysOff } = choice
  // A link can't go past the end of its pattern (#293)
  const endDate = choice.endDate ?? shiftPattern.endDate
  try {
    return {
      shiftPattern,
      startDate,
      endDate,
      daysOff,
      ...shiftAssignmentModel.resolveLinkStart(shiftPattern, {
        ...choice,
        endDate
      })
    }
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error
    throw new z.ZodError(
      error.issues.map((issue) => ({ ...issue, path: toUserPath(issue.path) }))
    )
  }
}

const resolvePeriods = ({
  companyId,
  userId,
  periods,
  stretches,
  savedPatterns,
  shiftPatterns
}: {
  companyId: string
  userId: string
  periods: Extract<TValidChoices[string], { kind: 'periods' }>['periods']
  stretches: TScheduleStretch[]
  savedPatterns: TShiftPatternWithVersions[]
  // The patterns the import creates, which a period with the times of the punches adds to
  shiftPatterns: TImportedShiftPattern[]
}): TPlannedPeriod[] => {
  // An open period goes up to the end of its pattern, so another one may start after it
  const issues: z.core.$ZodIssue[] = findOverlappingPeriods(
    periods.map((period) => {
      const shiftPattern =
        period.source === 'pattern'
          ? savedPatterns.find(({ id }) => id === period.shiftPatternId)
          : undefined
      return {
        startDate: period.startDate,
        endDate: period.endDate ?? shiftPattern?.endDate ?? null
      }
    })
  ).map((index) => ({
    code: 'custom',
    path: ['scheduleChoices', userId, 'periods', index, 'startDate'],
    message: 'O período começa dentro de outro',
    input: periods[index].startDate
  }))
  const planned: TPlannedPeriod[] = []
  for (const [index, period] of periods.entries()) {
    const { startDate, endDate, daysOff } = period
    const basePath = ['periods', index]
    if (period.source === 'pattern') {
      try {
        const { shiftPattern, ...link } = resolveChosenLink(
          userId,
          period,
          savedPatterns,
          basePath
        )
        planned.push({
          startDate,
          endDate: link.endDate,
          link: { shiftPattern, ...link },
          data: { userId, shiftPatternId: shiftPattern.id, ...link },
          shiftPattern
        })
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error
        issues.push(...error.issues)
      }
      continue
    }
    const stretch = stretches.find(
      (stretch) => getSuggestionId(stretch) === period.suggestionId
    )
    const version = stretch && toSuggestedVersion(companyId, stretch, startDate)
    if (!version) {
      issues.push({
        code: 'custom',
        path: ['scheduleChoices', userId, ...basePath, 'shiftPatternId'],
        message: 'O horário das batidas mudou. Escolha a escala de novo',
        input: period.suggestionId
      })
      continue
    }
    const shiftPattern = addSuggestedPattern({
      version,
      savedPatterns,
      shiftPatterns
    })
    const link = {
      startDate,
      endDate,
      cycleStartDay: getWeeklyCycleDay(1, startDate),
      rotationStage: null,
      daysOff
    }
    planned.push({
      startDate,
      endDate,
      link: 'id' in shiftPattern ? { shiftPattern, ...link } : null,
      data: {
        userId,
        ...link,
        ...('id' in shiftPattern
          ? { shiftPatternId: shiftPattern.id }
          : { shiftPatternKey: shiftPattern.key })
      },
      shiftPattern
    })
  }
  if (issues.length > 0) throw new z.ZodError(issues)
  return planned
}

const planSchedules = ({
  companyId,
  startDate,
  reportSchedules,
  matches,
  savedPatterns,
  savedAssignments,
  scheduleGroups,
  stretches,
  choices
}: {
  companyId: string
  startDate: string
  reportSchedules: TReportSchedule[]
  matches: TUserMatches
  savedPatterns: TShiftPatternWithVersions[]
  savedAssignments: TShiftAssignmentWithPattern[]
  scheduleGroups: TScheduleGroup[]
  stretches: Map<string, TScheduleStretch[]>
  choices: TValidChoices
}): {
  shiftPatterns: TImportedShiftPattern[]
  links: TPlannedLink[]
  periods: TPlannedPeriods[]
} => {
  const defaults = new Map(
    scheduleGroups.flatMap(({ defaultChoice, users }) =>
      users.map(({ id }) => [id, defaultChoice] as const)
    )
  )
  const getKind = (userId: string): string | undefined =>
    choices[userId]?.kind ?? defaults.get(userId)
  const { shiftPatterns, shiftAssignments } = getShiftPatternsToImport({
    companyId,
    reportSchedules: reportSchedules.filter(({ userName }) => {
      const user = matches.get(userName)
      return user && getKind(user.id) === 'report'
    }),
    matches,
    savedPatterns,
    savedAssignments
  })
  const patternNames = new Map([
    ...savedPatterns.map(({ id, name }) => [id, name] as const),
    ...shiftPatterns.map(({ key, name }) => [key, name] as const)
  ])

  const links: TPlannedLink[] = []
  const plannedPeriods: TPlannedPeriods[] = []
  const errors: z.core.$ZodIssue[] = []
  for (const user of matches.values()) {
    const userLinks = savedAssignments
      .filter(({ userId }) => userId === user.id)
      .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
    const choice = choices[user.id]
    if (choice?.kind === 'pattern') {
      try {
        const { shiftPattern, ...link } = resolveChosenLink(
          user.id,
          choice,
          savedPatterns
        )
        const { isUnchanged, ended, removed } = planLinkReplacement(userLinks, {
          shiftPattern,
          ...link
        })
        if (isUnchanged) continue
        links.push({
          user,
          shiftPatternName: shiftPattern.name,
          data: { userId: user.id, shiftPatternId: shiftPattern.id, ...link },
          ended,
          removed
        })
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error
        errors.push(...error.issues)
      }
      continue
    }
    if (choice?.kind === 'periods') {
      try {
        const plan = planPeriods(
          userLinks,
          resolvePeriods({
            companyId,
            userId: user.id,
            periods: choice.periods,
            stretches: stretches.get(user.id) ?? [],
            savedPatterns,
            shiftPatterns
          })
        )
        if (plan.created.length > 0) plannedPeriods.push({ user, plan })
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error
        errors.push(...error.issues)
      }
      continue
    }
    const assignment = shiftAssignments.find(({ userId }) => userId === user.id)
    if (!assignment) continue
    links.push({
      user,
      shiftPatternName: patternNames.get(
        'shiftPatternId' in assignment
          ? assignment.shiftPatternId
          : assignment.shiftPatternKey
      )!,
      data: { ...assignment, endDate: null, rotationStage: null, daysOff: [] },
      ...splitReplacedLinks(userLinks, startDate)
    })
  }
  if (errors.length > 0) throw new z.ZodError(errors)
  return { shiftPatterns, links, periods: plannedPeriods }
}

const toPeriodAssignment = ({
  data,
  shiftPattern
}: TPlannedPeriod): TShiftAssignmentInput => ({
  ...data,
  id: '',
  shiftPattern:
    'id' in shiftPattern
      ? shiftPattern
      : {
          versions: [
            {
              periods: [],
              variantDays: [],
              rotationStages: 0,
              ...shiftPattern.version
            } as unknown as TShiftPatternWithVersions['versions'][number]
          ],
          monthlyCompensation: false,
          compensatedHolidays: false,
          dailyLimit: null,
          endDate: null
        }
})

// The links the employee has once the periods are saved
const listPeriodAssignments = (
  links: TShiftAssignmentWithPattern[],
  { created, changed, removed }: TPlannedPeriods['plan']
): TShiftAssignmentInput[] => {
  const removedIds = new Set(removed.map(({ id }) => id))
  const pieces = new Map(changed.map(({ link, pieces }) => [link.id, pieces]))
  return [
    ...links
      .filter(({ id }) => !removedIds.has(id))
      .flatMap((link) =>
        (pieces.get(link.id) ?? [link]).map((piece) => ({ ...link, ...piece }))
      ),
    ...created.map((period) => toPeriodAssignment(period))
  ]
}

// Null for a pattern the import creates, which has the times of the report
const toPlannedAssignment = (
  { data }: TPlannedLink,
  savedPatterns: TShiftPatternWithVersions[]
): TShiftAssignmentInput | null =>
  'shiftPatternId' in data
    ? {
        ...data,
        id: '',
        shiftPattern: savedPatterns.find(
          ({ id }) => id === data.shiftPatternId
        )!
      }
    : null

const usesPattern = (data: TPlannedLinkData, key: string): boolean =>
  'shiftPatternKey' in data && data.shiftPatternKey === key

const toPeriodsData = ({
  created,
  changed,
  removed
}: TPlannedPeriods['plan']): {
  created: TPlannedLinkData[]
  changed: { id: string; pieces: TLinkPiece[] }[]
  removedIds: string[]
} => ({
  created: created.map(({ data }) => data),
  changed: changed.map(({ link: { id }, pieces }) => ({ id, pieces })),
  removedIds: removed.map(({ id }) => id)
})

const listDates = ({
  startDate,
  endDate
}: Pick<TReportJustification, 'startDate' | 'endDate'>): string[] =>
  Array.from(
    { length: dayjs(endDate).diff(dayjs(startDate), 'day') + 1 },
    (_, index) => dayjs(startDate).add(index, 'day').format('YYYY-MM-DD')
  )

const listWorkedDays = ({
  period: { startDate, endDate },
  punchRecords,
  matches,
  maxContinuousWork
}: {
  period: TReportPeriod
  punchRecords: TReportPunchRecord[]
  matches: TUserMatches
  maxContinuousWork: number
}): Map<string, TWorkedDay[]> => {
  const recordsByName = Map.groupBy(punchRecords, ({ userName }) => userName)
  return new Map(
    matches.entries().map(([employeeName, { id }]) => [
      id,
      groupByDay(
        (recordsByName.get(employeeName) ?? []).map(
          ({ datetime }) => ({ datetime, disregardedAt: null }) as PunchRecord
        ),
        { initialDate: startDate, finalDate: endDate },
        { maxContinuousWork }
      ).map(({ date, punchRecords }) => ({
        date,
        times: punchRecords.map(({ datetime }) =>
          getMinutesFromDate(datetime, date)
        )
      }))
    ])
  )
}

type TUserUpdate = ReturnType<typeof getUsersToUpdate>[number]

const toFieldText = (key: string, value: unknown): string | null => {
  if (!value) return null
  return key === 'admissionDate'
    ? formatAdmissionDate({ admissionDate: value as Date })
    : String(value)
}

const listFieldChanges = (
  user: User,
  update: TUserUpdate
): TImportReview['users'][number]['changes'] => {
  const changes: TImportReview['users'][number]['changes'] = []
  for (const [field, value] of Object.entries(update)) {
    const before = toFieldText(field, user[field as keyof User])
    const after = toFieldText(field, value)
    if (after !== null && before !== after) {
      changes.push({ field, before, after })
    }
  }
  return changes
}

const toReviewLink = (link: TShiftAssignmentWithPattern): TReviewLink => ({
  shiftPatternName: link.shiftPattern.name,
  startDate: link.startDate,
  endDate: link.endDate
})

type TPlannedJustification = {
  id: string
  userId: string
  reviewed: TReviewJustification
}

type TReportPunch = Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'> & {
  reason: string
}

const resolveChosenReasons = (
  choices: Record<string, string>,
  reasons: PunchReason[]
): Map<string, string> => {
  const chosen = new Map<string, string>()
  const errors: z.core.$ZodIssue[] = []
  for (const [punchId, reasonId] of Object.entries(choices)) {
    const reason = reasons.find(({ id }) => id === reasonId)
    if (reason && allowsTreatment(reason, 'inclusion')) {
      chosen.set(punchId, reason.name)
      continue
    }
    errors.push({
      code: 'custom',
      path: ['punchReasons', punchId],
      message: 'O motivo não foi encontrado',
      input: reasonId
    })
  }
  if (errors.length > 0) throw new z.ZodError(errors)
  return chosen
}

// The check shows the import without any choice, so it stays the same while the editor makes them (#343)
const checkPunches = async ({
  companyId,
  period,
  users,
  reportPlan,
  included,
  reportClock,
  reportDisregarded,
  savedRecords,
  legacyReason,
  reasons,
  wholeDays,
  corrections,
  lastClosing,
  chosenReasons,
  leftOutIds
}: {
  companyId: string
  period: TReportPeriod
  users: User[]
  reportPlan: ReturnType<typeof planPunchRecords>
  included: TReportPunch[]
  reportClock: { user: User | undefined; datetime: Date }[]
  reportDisregarded: Date[]
  savedRecords: PunchRecord[]
  legacyReason: string
  reasons: PunchReason[]
  wholeDays: TPlannedJustification[]
  corrections: TPunchCheck['corrections']
  lastClosing: HoursBankClosing | null
  chosenReasons: Record<string, string>
  leftOutIds: Set<string>
}): Promise<{
  punchRecordPlan: TCheckedPlan
  closed: Pick<PunchRecord, 'userId'>[]
  check: TPunchCheck | null
  oddDays: number
}> => {
  const chosen = resolveChosenReasons(chosenReasons, reasons)
  const usersById = new Map(users.map((user) => [user.id, user]))
  const [{ journeyRules }, shiftDays] = await Promise.all([
    journeyRulesModel.findByCompanyId(companyId),
    shiftAssignmentModel.findCompanyDays({
      companyId,
      ...getSurroundingPeriod({
        initialDate: period.startDate,
        finalDate: period.endDate
      })
    })
  ])
  const isClosed = (datetime: Date): boolean =>
    isInClosedPeriod(getPunchDate(datetime), lastClosing)
  const { plan, closed } = splitClosedPunches(
    reportPlan,
    new Map(savedRecords.map((record) => [record.id, record])),
    isClosed
  )

  const userRecords = savedRecords.filter(
    ({ userId }) => userId !== null && usersById.has(userId)
  )
  const savedIncluded = userRecords.filter((record) => {
    const date = getPunchDate(record.datetime)
    return (
      isIncluded(record) &&
      date >= period.startDate &&
      date <= period.endDate &&
      !isClosed(record.datetime)
    )
  })
  const sources = await punchRecordRepository.findLastEventSources(
    savedIncluded.map(({ id }) => id)
  )
  // The punches imported before the history (#197) have no event, only the generic text
  const changeable = savedIncluded.filter(
    ({ id, reason }) =>
      sources.get(id) === 'import' ||
      (!sources.has(id) && reason === legacyReason)
  )
  const getUser = (userId: string | null): User => usersById.get(userId!)!
  const getId = ({
    userId,
    datetime
  }: Pick<PunchRecord, 'userId' | 'datetime'>): string =>
    getPunchId({ userId: userId!, datetime })
  const punchRecordPlan = applyPunchChoices({
    plan,
    changeable,
    getId,
    reasons: chosen,
    leftOut: leftOutIds
  })

  const toRecord = (userId: string | null, datetime: Date): PunchRecord =>
    ({
      id: getId({ userId, datetime }),
      companyId,
      userId,
      datetime,
      disregardedAt: null
    }) as PunchRecord
  const disregardedIds = new Set(plan.disregard.map(({ id }) => id))
  const clockRecords = reportClock.flatMap(({ user, datetime }) =>
    user ? toRecord(user.id, datetime) : []
  )
  const listPunches = (
    create: TReportPunch[]
  ): Map<string | null, PunchRecord[]> =>
    Map.groupBy(
      mergePunches({
        saved: userRecords,
        disregardedIds,
        created: create.map(({ userId, datetime }) =>
          toRecord(userId, datetime)
        ),
        reportClock: clockRecords
      }),
      ({ userId }) => userId
    )
  const shiftDaysByUserId = new Map(
    shiftDays.map(({ userId, days }) => [userId, days])
  )
  // A day that isn't over still waits for its punches
  const yesterday = wallClockNow().subtract(1, 'day').format('YYYY-MM-DD')
  const listDays = (
    punches: Map<string | null, PunchRecord[]>
  ): { user: User; days: TPunchRecordDay[] }[] =>
    users.map((user) => ({
      user,
      days: groupByDay(
        punches.get(user.id) ?? [],
        { initialDate: period.startDate, finalDate: period.endDate },
        {
          shiftDays: shiftDaysByUserId.get(user.id) ?? [],
          maxContinuousWork: journeyRules.maxContinuousWork
        }
      )
    }))
  const isIncomplete = (day: TPunchRecordDay): boolean =>
    isOddDay(day) &&
    day.date <= yesterday &&
    !isInClosedPeriod(day.date, lastClosing)

  const punches = listPunches(plan.create)
  const userDays = listDays(punches)
  const dayById = new Map(
    userDays.flatMap(({ days }) =>
      days.flatMap(({ date, punchRecords }) =>
        punchRecords.map(({ id }) => [id, date] as const)
      )
    )
  )
  const createdIds = new Set(plan.create.map((record) => getId(record)))
  const reportReasons = new Map(
    plan.updateReasons.map(({ id, reason }) => [id, reason])
  )
  const changeableIds = new Set(changeable.map(({ id }) => id))
  const reportIds = new Set(included.map((record) => getId(record)))
  const toChecked = (
    { userId, datetime }: Pick<PunchRecord, 'userId' | 'datetime'>,
    fields: Pick<TCheckedPunch, 'reason' | 'isSaved' | 'canChange'>
  ): TCheckedPunch => ({
    id: getId({ userId, datetime }),
    userId: getUser(userId).id,
    name: getUser(userId).name,
    datetime,
    ...fields
  })

  const check: TPunchCheck = {
    gaps: findClockGaps({
      clockTimes: [
        ...savedRecords
          .filter((record) => !isIncluded(record))
          .map(({ datetime }) => datetime),
        ...reportClock.map(({ datetime }) => datetime),
        ...reportDisregarded
      ],
      punches: [
        ...plan.create.map((record) =>
          toChecked(record, {
            reason: record.reason,
            isSaved: false,
            canChange: true
          })
        ),
        ...savedIncluded.map((record) =>
          toChecked(record, {
            reason: reportReasons.get(record.id) ?? record.reason,
            isSaved: true,
            canChange: changeableIds.has(record.id)
          })
        )
      ]
    }).filter(({ punches }) => punches.some(({ canChange }) => canChange)),
    nearby: plan.create.flatMap(({ userId, datetime }) => {
      const others = findNearbyTimes(
        datetime,
        (punches.get(userId) ?? []).map((record) => record.datetime)
      )
      return others.length > 0
        ? {
            id: getId({ userId, datetime }),
            name: getUser(userId).name,
            date: getPunchDate(datetime),
            datetime,
            others
          }
        : []
    }),
    oddDays: userDays.flatMap(({ user, days }) =>
      days
        .filter((day) => isIncomplete(day))
        .map(({ date, punchRecords }) => ({
          userId: user.id,
          name: user.name,
          date,
          punches: punchRecords.map(({ id, datetime }) => ({
            id: createdIds.has(id) ? id : null,
            datetime
          }))
        }))
    ),
    justifiedDays: wholeDays.flatMap(({ id, userId, reviewed }) => {
      const days = userDays
        .find(({ user }) => user.id === userId)!
        .days.filter(
          ({ date, punchRecords }) =>
            date >= reviewed.startDate &&
            date <= reviewed.endDate &&
            punchRecords.length > 0
        )
        .map(({ date, punchRecords }) => ({
          date,
          times: punchRecords.map(({ datetime }) => datetime)
        }))
      return days.length > 0 ? { id, justification: reviewed, days } : []
    }),
    corrections,
    missing: changeable
      .filter((record) => !reportIds.has(getId(record)))
      .toSorted((a, b) => a.datetime.getTime() - b.datetime.getTime())
      .map(({ id, userId, datetime, reason }) => ({
        id,
        name: getUser(userId).name,
        userId: getUser(userId).id,
        date: dayById.get(id) ?? getPunchDate(datetime),
        datetime,
        reason
      }))
  }
  const remainingDays =
    punchRecordPlan.leftOut.length > 0
      ? listDays(listPunches(punchRecordPlan.create))
      : userDays
  return {
    punchRecordPlan,
    closed,
    check: isEmptyCheck(check) ? null : check,
    oddDays: remainingDays.reduce(
      (total, { days }) =>
        total + days.filter((day) => isIncomplete(day)).length,
      0
    )
  }
}

type TImportPlan = {
  review: TImportReview
  savedRecords: PunchRecord[]
  usersToUpdate: TUserUpdate[]
  punchRecordPlan: TCheckedPlan
  shiftPatterns: TImportedShiftPattern[]
  links: TPlannedLink[]
  periods: TPlannedPeriods[]
  justifications: TInputData<Justification>[]
  corrections: TCorrection[]
  codeMappings: TInputData<JustificationCodeMapping>[]
  reasonMappings: TInputData<PunchReasonMapping>[]
  typeNames: Map<string, string>
  patternNames: Map<string, string>
  usersById: Map<string, User>
}

// Reads everything and saves nothing, so the review shows exactly what the confirmation saves (#342)
const planImport = async ({
  file,
  format,
  company: { id: companyId },
  resolutions,
  motiveResolutions,
  scheduleChoices,
  punchReasons: chosenReasons,
  leftOut
}: Omit<TFileSynchronizationParams, 'actor'>): Promise<
  Omit<TFileReview, 'review'> & { plan: TImportPlan | null }
> => {
  const validInput = importFileSchema.parse({
    resolutions,
    motiveResolutions,
    scheduleChoices,
    punchReasons: chosenReasons,
    leftOut
  })
  const [report, users, company] = await Promise.all([
    timeCardReportModel.read(format, file),
    // The users come from the last synchronization, since the server doesn't reach the device (#196)
    userModel.findManyByCompanyId(companyId),
    companyModel.findUniqueById(companyId)
  ])
  const matches = matchUsers(users, report.users)
  const matchedUsers = matches.values().toArray()
  const userIds = matchedUsers.map(({ id }) => id)
  const { startDate, endDate } = report.period
  const reportJustifications = report.justifications.filter(({ userName }) =>
    matches.has(userName)
  )

  const reportCodes = new Set(reportJustifications.map(({ code }) => code))
  const [
    codes,
    punchReasons,
    unknownHolidays,
    savedPatterns,
    savedAssignments,
    { journeyRules }
  ] = await Promise.all([
    resolveCodes({
      codes: reportCodes.values().toArray(),
      format,
      companyId,
      resolutions: validInput.resolutions
    }),
    resolvePunchReasons({
      motives: collectMotives({
        punchRecords: report.punchRecords,
        disregardedRecords: report.disregardedRecords,
        matches,
        format
      }),
      format,
      companyId,
      resolutions: validInput.motiveResolutions
    }),
    findUnknownHolidays(companyId, report.holidays),
    shiftPatternModel.findManyByCompanyId(companyId),
    shiftAssignmentModel.findManyByUserIds(userIds),
    journeyRulesModel.findByCompanyId(companyId)
  ])
  const adjustedDays =
    await shiftAssignmentRepository.countAdjustmentsByAssignmentIds(
      savedAssignments.map(({ id }) => id)
    )
  // Only from the report, so the suggestions stay the same whatever the choices
  const workedDays = listWorkedDays({
    period: report.period,
    punchRecords: report.punchRecords,
    matches,
    maxContinuousWork: journeyRules.maxContinuousWork
  })
  const stretches = new Map(
    matches.entries().map(([employeeName, { id }]) => [
      id,
      findScheduleStretches({
        days: workedDays.get(id) ?? [],
        period: report.period,
        skippedDates: new Set([
          ...report.holidays,
          ...reportJustifications
            .filter(({ userName }) => userName === employeeName)
            .flatMap((justification) => listDates(justification))
        ]),
        hasLinkAfter: savedAssignments.some(
          (link) =>
            link.userId === id &&
            (link.endDate === null || link.endDate > endDate)
        )
      })
    ])
  )
  const scheduleGroups = groupSchedules({
    companyId,
    startDate,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments,
    adjustedDays,
    workedDays,
    stretches
  })
  const summary = {
    period: report.period,
    employees: matchedUsers.map(({ name }) => name),
    ignoredEmployees: report.users
      .filter(({ name }) => !matches.has(name))
      .map(({ name }) => name),
    scheduleGroups
  }
  const unresolved: TUnresolvedImport = {
    unknownCodes: codes.unknownCodes,
    codeUses: countCodeUses(reportJustifications, codes.unknownCodes),
    types: codes.types,
    unknownMotives: punchReasons.unknownMotives,
    reasons: punchReasons.reasons.map(({ id, name, inclusion, disregard }) => ({
      id,
      name,
      inclusion,
      disregard
    })),
    unknownHolidays
  }
  if (
    unresolved.unknownCodes.length > 0 ||
    unresolved.unknownMotives.length > 0 ||
    unresolved.unknownHolidays.length > 0
  ) {
    return { ...summary, unresolved, check: null, oddDays: 0, plan: null }
  }

  const { shiftPatterns, links, periods } = planSchedules({
    companyId,
    startDate,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments,
    scheduleGroups,
    stretches,
    choices: validInput.scheduleChoices
  })

  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const typeNames = new Map(codes.types.map(({ id, name }) => [id, name]))
  const [savedJustifications, savedAdjustments, savedRecords, employments] =
    await Promise.all([
      justificationRepository.findManyInPeriodByUserIds({
        userIds,
        initialDate: startDate,
        finalDate: endDate
      }),
      shiftAssignmentRepository.findAdjustmentsByUserIds({
        userIds,
        initialDate: startDate,
        finalDate: endDate
      }),
      matchedUsers.length > 0
        ? // Every employee, since the punches of the others tell whether the clock was working (#343)
          punchRecordModel.findManyByUserIds({
            companyId,
            userIds: users.map(({ id }) => id)
          })
        : [],
      userEmploymentRepository.findManyByUserIds(userIds)
    ])

  const leftOutIds = new Set(validInput.leftOut)
  const usersById = new Map(matchedUsers.map((user) => [user.id, user]))
  const linksByUserId = Map.groupBy(savedAssignments, ({ userId }) => userId)
  const adjustmentsByUserId = Map.groupBy(
    savedAdjustments,
    ({ userId }) => userId
  )
  const {
    items: plannedJustifications,
    corrections,
    possibleCorrections
  } = planJustifications({
    justifications: reportJustifications.map(
      ({ userName, code, shift, ...period }) => {
        const { userId, typeId, startDate, endDate, startTime, endTime, note } =
          justificationCreateSchema.parse({
            ...period,
            companyId,
            userId: matches.get(userName)!.id,
            typeId: codes.typesByCode.get(code)?.id
          })
        return {
          reported: {
            userId,
            typeId,
            startDate,
            endDate,
            startTime,
            endTime,
            note
          },
          shift
        }
      }
    ),
    schedules: new Map(
      userIds.map((userId) => {
        const byPeriod = periods.find(({ user }) => user.id === userId)
        const userLinks = linksByUserId.get(userId) ?? []
        const userAdjustments = adjustmentsByUserId.get(userId) ?? []
        if (byPeriod) {
          const removedIds = new Set(byPeriod.plan.removed.map(({ id }) => id))
          return [
            userId,
            {
              followsReport: false,
              links: listPeriodAssignments(userLinks, byPeriod.plan),
              // The adjustments of a removed link go with it
              adjustments: userAdjustments.filter(
                ({ shiftAssignmentId }) =>
                  shiftAssignmentId === null ||
                  !removedIds.has(shiftAssignmentId)
              )
            }
          ]
        }
        const planned = links.find(({ user }) => user.id === userId)
        return [
          userId,
          getImportedSchedule({
            links: userLinks,
            adjustments: userAdjustments,
            planned: planned
              ? {
                  link: toPlannedAssignment(planned, savedPatterns),
                  startDate: planned.data.startDate,
                  ended: planned.ended,
                  removed: planned.removed
                }
              : null
          })
        ]
      })
    ),
    saved: savedJustifications,
    lastClosing,
    leftOutIds
  })
  const toReviewed = (
    { userId, typeId, ...period }: TInputData<Justification>,
    before: Justification | null
  ): TReviewJustification => ({
    name: usersById.get(userId)!.name,
    typeName: typeNames.get(typeId) ?? '',
    startDate: period.startDate,
    endDate: period.endDate,
    startTime: period.startTime,
    endTime: period.endTime,
    previousTimes: before && {
      startTime: before.startTime!,
      endTime: before.endTime!
    }
  })
  const listReviewed = (
    outcome: TPlannedItem['outcome']
  ): TReviewJustification[] =>
    plannedJustifications
      .filter((item) => item.outcome === outcome)
      .map(({ justification, before }) => toReviewed(justification, before))
  const justifications = plannedJustifications
    .filter(({ outcome }) => outcome === 'created')
    .map(({ justification }) => justification)
  const reviewedJustifications: TImportReview['justifications'] = {
    created: listReviewed('created'),
    corrected: listReviewed('corrected'),
    skipped: listReviewed('skipped'),
    leftOut: listReviewed('leftOut'),
    closed: listReviewed('closed'),
    withoutShift: plannedJustifications
      .filter(
        ({ outcome, isWithoutShift }) =>
          isWithoutShift && ['created', 'unchanged'].includes(outcome)
      )
      .map(({ justification }) => toReviewed(justification, null)),
    unchanged: plannedJustifications.filter(
      ({ outcome }) => outcome === 'unchanged'
    ).length
  }
  const wholeDays: TPlannedJustification[] = plannedJustifications
    .filter(
      ({ justification, outcome }) =>
        justification.startTime === null &&
        ['created', 'leftOut'].includes(outcome)
    )
    .map(({ id, justification }) => ({
      id,
      userId: justification.userId,
      reviewed: toReviewed(justification, null)
    }))

  const toTreatedPunch = (
    employeeName: string,
    datetime: Date,
    treatment: TPunchTreatment,
    motive: string
  ): {
    companyId: string
    userId: string
    datetime: Date
    reason: string
  } => ({
    companyId,
    userId: matches.get(employeeName)!.id,
    datetime,
    reason: punchReasons.reasonsByMotive.get(
      `${treatment}|${getMotiveKey(motive)}`
    )!.name
  })
  const included = report.punchRecords
    .filter(
      ({ afdDatetime, userName }) => !afdDatetime && matches.has(userName)
    )
    .map((record) =>
      toTreatedPunch(
        record.userName,
        record.datetime,
        'inclusion',
        getIncludedMotive(record, format)
      )
    )
  const reportPlan = planPunchRecords({
    included,
    disregarded: report.disregardedRecords
      .filter(({ userName }) => matches.has(userName))
      .map((record) =>
        toTreatedPunch(
          record.userName,
          record.datetime,
          'disregard',
          getDisregardedMotive(record, format)
        )
      ),
    savedRecords,
    legacyReason: getImportedPunchReason(format)
  })
  const {
    punchRecordPlan,
    closed: closedPunches,
    check,
    oddDays
  } = await checkPunches({
    companyId,
    period: report.period,
    users: matchedUsers,
    reportPlan,
    included,
    reportClock: report.punchRecords
      .filter(({ afdDatetime }) => afdDatetime)
      .map(({ userName, datetime }) => ({
        user: matches.get(userName),
        datetime
      })),
    reportDisregarded: report.disregardedRecords.map(
      ({ datetime }) => datetime
    ),
    savedRecords,
    legacyReason: getImportedPunchReason(format),
    reasons: punchReasons.reasons,
    wholeDays,
    corrections: possibleCorrections.map(({ before, after }) => ({
      id: before.id,
      justification: toReviewed(after, before)
    })),
    lastClosing,
    chosenReasons: validInput.punchReasons,
    leftOutIds
  })

  const previousDismissals = new Map(
    employments.map(({ userId, dismissalDate }) => [userId, dismissalDate])
  )
  const updates = getUsersToUpdate(
    matches,
    report.users,
    previousDismissals
  ).map((update) => ({
    update,
    changes: listFieldChanges(usersById.get(update.id)!, update)
  }))
  const changedUsers = updates.filter(({ changes }) => changes.length > 0)

  const userIdByRecordId = new Map(
    savedRecords.map(({ id, userId }) => [id, userId])
  )
  const countByUserId = (
    ids: (string | null | undefined)[]
  ): Map<string, number> => {
    const counts = new Map<string, number>()
    for (const id of ids) {
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }
  const punchCounts = {
    created: countByUserId(punchRecordPlan.create.map(({ userId }) => userId)),
    updated: countByUserId(
      punchRecordPlan.updateReasons.map(({ id }) => userIdByRecordId.get(id))
    ),
    disregarded: countByUserId(
      punchRecordPlan.disregard.map(({ id }) => userIdByRecordId.get(id))
    ),
    unchanged: countByUserId(
      punchRecordPlan.unchanged.map(({ userId }) => userId)
    ),
    notFound: countByUserId(
      punchRecordPlan.skippedDisregards.map(({ userId }) => userId)
    ),
    closed: countByUserId(closedPunches.map(({ userId }) => userId)),
    leftOut: countByUserId(punchRecordPlan.leftOut.map(({ userId }) => userId))
  }

  const toRemovedLinks = (
    removed: TShiftAssignmentWithPattern[]
  ): TImportReview['schedules']['changes'][number]['removed'] =>
    removed.map((link) => ({
      ...toReviewLink(link),
      adjustedDays: adjustedDays.get(link.id) ?? 0
    }))

  // A report without the registration keeps the saved one
  const { registration } = report.company
  const review: Omit<TImportReview, 'token'> = {
    chosenReasons: punchRecordPlan.create.filter(
      ({ previousReason }) => previousReason !== null
    ).length,
    companyRegistration:
      registration && registration !== company.registration
        ? { before: company.registration, after: registration }
        : null,
    users: changedUsers.map(({ update: { id }, changes }) => ({
      id,
      name: usersById.get(id)!.name,
      changes
    })),
    punches: matchedUsers
      .map(({ id, name }) => ({
        userId: id,
        name,
        created: punchCounts.created.get(id) ?? 0,
        updated: punchCounts.updated.get(id) ?? 0,
        disregarded: punchCounts.disregarded.get(id) ?? 0,
        unchanged: punchCounts.unchanged.get(id) ?? 0,
        notFound: punchCounts.notFound.get(id) ?? 0,
        closed: punchCounts.closed.get(id) ?? 0,
        leftOut: punchCounts.leftOut.get(id) ?? 0
      }))
      .filter((row) =>
        Object.values(row).some(
          (value) => typeof value === 'number' && value > 0
        )
      ),
    justifications: reviewedJustifications,
    schedules: {
      created: shiftPatterns.map(({ key, name }) => ({
        name,
        users:
          links.filter(({ data }) => usesPattern(data, key)).length +
          periods.filter(({ plan }) =>
            plan.created.some(({ data }) => usesPattern(data, key))
          ).length
      })),
      changes: [
        ...links.map(({ user, shiftPatternName, data, ended, removed }) => ({
          userId: user.id,
          name: user.name,
          links: [
            {
              shiftPatternName,
              startDate: data.startDate,
              endDate: data.endDate
            }
          ],
          ended: ended.map((link) => toReviewLink(link)),
          changed: [],
          removed: toRemovedLinks(removed)
        })),
        ...periods.map(({ user, plan: { created, changed, removed } }) => ({
          userId: user.id,
          name: user.name,
          links: created.map(({ shiftPattern, startDate, endDate }) => ({
            shiftPatternName: shiftPattern.name,
            startDate,
            endDate
          })),
          ended: [],
          changed: changed.map(({ link, pieces }) => ({
            ...toReviewLink(link),
            pieces: pieces.map(({ startDate, endDate }) => ({
              startDate,
              endDate
            }))
          })),
          removed: toRemovedLinks(removed)
        }))
      ],
      kept: matchedUsers.length - links.length - periods.length
    }
  }
  // Everything the import saves or replaces, so any change of it since the review gives another token
  const token = createHash('sha256')
    .update(
      JSON.stringify({
        review,
        punchRecordPlan,
        shiftPatterns,
        links: links.map(({ data, ended, removed }) => ({
          data,
          ended: ended.map(({ id }) => id),
          removed: removed.map(({ id }) => id)
        })),
        periods: periods.map(({ plan }) => toPeriodsData(plan)),
        justifications,
        corrections: corrections.map(({ after }) => after),
        codeMappings: codes.codeMappings,
        reasonMappings: punchReasons.reasonMappings
      })
    )
    .digest('hex')

  return {
    ...summary,
    unresolved: null,
    check,
    oddDays,
    plan: {
      review: { ...review, token },
      savedRecords,
      usersToUpdate: changedUsers.map(({ update }) => update),
      punchRecordPlan,
      shiftPatterns,
      links,
      periods,
      justifications,
      corrections,
      codeMappings: codes.codeMappings,
      reasonMappings: punchReasons.reasonMappings,
      typeNames,
      patternNames: new Map(savedPatterns.map(({ id, name }) => [id, name])),
      usersById
    }
  }
}

export const reviewFile = async (
  params: Omit<TFileSynchronizationParams, 'actor'>
): Promise<TFileReview> => {
  const { plan, ...result } = await planImport(params)
  return { ...result, review: plan?.review ?? null }
}

// The plan is made again from the file, never taken from the client, and saved only when it is the reviewed one
export const importFile = async ({
  actor,
  reviewToken,
  ...params
}: TFileSynchronizationParams & { reviewToken: string }): Promise<void> => {
  const { company } = params
  const { plan } = await planImport(params)
  if (plan?.review.token !== reviewToken) throw new ImportReviewOutdatedError()
  const {
    review: { companyRegistration },
    savedRecords,
    usersToUpdate,
    punchRecordPlan,
    shiftPatterns,
    links,
    periods,
    justifications,
    corrections,
    codeMappings,
    reasonMappings,
    typeNames,
    patternNames,
    usersById
  } = plan
  // The import is a treatment too, so the history names the member who imported (#197)
  const toEvent = (
    event: Omit<TPunchRecordEventData, 'source' | 'actorId' | 'actorName'>
  ): TPunchRecordEventData => ({
    ...event,
    source: 'import',
    actorId: actor.id,
    actorName: actor.name
  })
  const savedById = new Map(savedRecords.map((record) => [record.id, record]))
  const disregardedAt = new Date()

  const source = 'import'
  await synchronizationRepository.importFile(
    {
      company: companyRegistration
        ? toCompanyUpdate(
            companyUpdateSchema.parse({
              id: company.id,
              registration: companyRegistration.after
            })
          )
        : null,
      users: usersToUpdate,
      punchRecords: punchRecordPlan.create.map((record) => {
        const {
          companyId,
          userId,
          datetime,
          reason = null
        } = createIncludedSchema.parse(record)
        const { previousReason } = record
        return {
          data: { companyId, userId, datetime, reason, origin: 'included' },
          event: toEvent({
            action: 'include',
            datetime,
            reason,
            previousReason
          })
        }
      }),
      treatedPunchRecords: [
        ...punchRecordPlan.updateReasons.map(
          ({ id, reason, previousReason }) => ({
            id,
            data: { reason },
            event: toEvent({
              action: 'update',
              datetime: savedById.get(id)!.datetime,
              reason,
              previousReason
            })
          })
        ),
        ...punchRecordPlan.disregard.map(({ id, reason }) => ({
          id,
          data: { disregardedAt, disregardReason: reason },
          event: toEvent({
            action: 'disregard',
            datetime: savedById.get(id)!.datetime,
            reason
          })
        }))
      ],
      shiftPatterns: shiftPatterns.map((shiftPattern) => ({
        ...shiftPattern,
        companyId: company.id
      })),
      shiftAssignments: links.map(({ data }) => data),
      schedulePeriods: periods.map(({ plan }) => toPeriodsData(plan)),
      codeMappings,
      reasonMappings,
      justifications,
      correctedJustifications: corrections.map(
        ({ after: { id, startTime, endTime } }) => ({ id, startTime, endTime })
      )
    },
    {
      users: usersToUpdate.map(({ id, ...fields }) => {
        const user = usersById.get(id)!
        return buildUserEvent({
          actor,
          before: { user },
          after: { user: { ...user, ...fields } },
          source
        })
      }),
      shiftPattern: (shiftPattern) => {
        patternNames.set(shiftPattern.id, shiftPattern.name)
        return buildShiftPatternEvent({
          actor,
          action: 'create',
          after: shiftPattern,
          source
        })
      },
      replacedAssignments: ({ removed, ended }) => [
        ...removed.map((assignment) => {
          const shiftPatternName =
            patternNames.get(assignment.shiftPatternId) ?? ''
          return buildAssignmentEvent({
            actor,
            companyId: company.id,
            action: 'remove',
            shiftPatternName,
            before: { assignment, shiftPatternName },
            source
          })
        }),
        ...ended.map(({ before, after }) => {
          const shiftPatternName = patternNames.get(after.shiftPatternId) ?? ''
          return buildAssignmentEvent({
            actor,
            companyId: company.id,
            action: 'update',
            shiftPatternName,
            before: { assignment: before, shiftPatternName },
            after,
            source
          })
        })
      ],
      shiftAssignment: (assignment) =>
        buildAssignmentEvent({
          actor,
          companyId: company.id,
          action: 'create',
          shiftPatternName: patternNames.get(assignment.shiftPatternId) ?? '',
          after: assignment,
          source
        }),
      justifications: (created) =>
        created.map((justification) =>
          buildJustificationEvent({
            actor,
            companyId: company.id,
            action: 'create',
            typeName: typeNames.get(justification.typeId) ?? '',
            after: justification,
            source
          })
        ),
      correctedJustifications: (saved) => {
        const beforeById = new Map(
          corrections.map(({ before }) => [before.id, before])
        )
        return saved.map((justification) => {
          const typeName = typeNames.get(justification.typeId) ?? ''
          return buildJustificationEvent({
            actor,
            companyId: company.id,
            action: 'update',
            typeName,
            before: {
              justification: beforeById.get(justification.id)!,
              typeName
            },
            after: justification,
            source
          })
        })
      }
    }
  )
  // The report may fill the CPF of an employee the device saved without one
  await accountModel.createEmployeeAccounts(company.id)
}
