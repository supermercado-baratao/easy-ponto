import { createHash } from 'node:crypto'

import { z } from 'zod'

import type {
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
import { NotFoundError } from '@/infra/errors'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import { updateSchema as companyUpdateSchema } from '@/models/company/schema'
import { holidayModel } from '@/models/holiday/model'
import { findHolidayOnDate } from '@/models/holiday/utils'
import { buildJustificationEvent } from '@/models/justification/model'
import { createSchema as justificationCreateSchema } from '@/models/justification/schema'
import { findOverlappingJustification } from '@/models/justification/utils'
import { justificationTypeModel } from '@/models/justification-type/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import { createIncludedSchema } from '@/models/punch-record/schema'
import type { TPunchRecordEventData } from '@/models/punch-record/types'
import {
  buildAssignmentEvent,
  shiftAssignmentModel
} from '@/models/shift-assignment/model'
import {
  planLinkReplacement,
  splitReplacedLinks
} from '@/models/shift-assignment/utils'
import {
  buildShiftPatternEvent,
  shiftPatternModel
} from '@/models/shift-pattern/model'
import { timeCardReportModel } from '@/models/time-card-report/model'
import type {
  TReportSchedule,
  TTimeCardReportFormat
} from '@/models/time-card-report/types'
import { buildUserEvent, userModel } from '@/models/user/model'
import { formatAdmissionDate } from '@/models/user/utils'
import { justificationCodeMappingRepository } from '@/repositories/justification-code-mapping-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchReasonMappingRepository } from '@/repositories/punch-reason-mapping-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { synchronizationRepository } from '@/repositories/synchronization-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'

import { ImportReviewOutdatedError } from '../errors'
import { importFileSchema } from '../schema'
import type {
  TCodeResolutions,
  TFileReview,
  TFileSynchronizationParams,
  TImportReview,
  TMotiveResolutions,
  TReportMotive,
  TReviewJustification,
  TReviewLink,
  TScheduleGroup,
  TUnresolvedImport
} from '../types'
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
  getShiftPatternsToImport,
  groupSchedules,
  type TImportedShiftPattern
} from './shift-pattern'

type TResolvedCodes = {
  typesByCode: Map<string, Pick<JustificationType, 'id'>>
  codeMappings: TInputData<JustificationCodeMapping>[]
  unknownCodes: string[]
  types: Pick<JustificationType, 'id' | 'name'>[]
}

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
    types: savedTypes.map(({ id, name }) => ({ id, name }))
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

const isSameJustification = (
  justification: TInputData<Justification>,
  other: Justification
): boolean =>
  justification.typeId === other.typeId &&
  justification.startDate === other.startDate &&
  justification.endDate === other.endDate &&
  justification.startTime === other.startTime &&
  justification.endTime === other.endTime

type TValidChoices = z.infer<typeof importFileSchema>['scheduleChoices']

type TPlannedLink = {
  user: User
  shiftPatternName: string
  data: Pick<
    TShiftAssignmentWithPattern,
    | 'userId'
    | 'startDate'
    | 'endDate'
    | 'cycleStartDay'
    | 'rotationStage'
    | 'daysOff'
  > &
    ({ shiftPatternId: string } | { shiftPatternKey: string })
  ended: TShiftAssignmentWithPattern[]
  removed: TShiftAssignmentWithPattern[]
}

// Each error keeps the employee it belongs to, since every employee may have a pattern of their own
const resolveChosenLink = (
  userId: string,
  choice: Extract<TValidChoices[string], { kind: 'pattern' }>,
  savedPatterns: TShiftPatternWithVersions[]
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
  const { endDate } = shiftPattern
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

const planSchedules = ({
  companyId,
  startDate,
  reportSchedules,
  matches,
  savedPatterns,
  savedAssignments,
  scheduleGroups,
  choices
}: {
  companyId: string
  startDate: string
  reportSchedules: TReportSchedule[]
  matches: TUserMatches
  savedPatterns: TShiftPatternWithVersions[]
  savedAssignments: TShiftAssignmentWithPattern[]
  scheduleGroups: TScheduleGroup[]
  choices: TValidChoices
}): { shiftPatterns: TImportedShiftPattern[]; links: TPlannedLink[] } => {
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
  return { shiftPatterns, links }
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

type TImportPlan = {
  review: TImportReview
  savedRecords: PunchRecord[]
  usersToUpdate: TUserUpdate[]
  punchRecordPlan: ReturnType<typeof planPunchRecords>
  shiftPatterns: TImportedShiftPattern[]
  links: TPlannedLink[]
  justifications: TInputData<Justification>[]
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
  scheduleChoices
}: Omit<TFileSynchronizationParams, 'actor'>): Promise<
  Omit<TFileReview, 'review'> & { plan: TImportPlan | null }
> => {
  const validInput = importFileSchema.parse({
    resolutions,
    motiveResolutions,
    scheduleChoices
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
    savedAssignments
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
    shiftAssignmentModel.findManyByUserIds(userIds)
  ])
  const adjustedDays =
    await shiftAssignmentRepository.countAdjustmentsByAssignmentIds(
      savedAssignments.map(({ id }) => id)
    )
  const scheduleGroups = groupSchedules({
    companyId,
    startDate,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments,
    adjustedDays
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
    return { ...summary, unresolved, plan: null }
  }

  const { shiftPatterns, links } = planSchedules({
    companyId,
    startDate,
    reportSchedules: report.schedules,
    matches,
    savedPatterns,
    savedAssignments,
    scheduleGroups,
    choices: validInput.scheduleChoices
  })

  const typeNames = new Map(codes.types.map(({ id, name }) => [id, name]))
  const [savedJustifications, savedRecords, employments] = await Promise.all([
    justificationRepository.findManyInPeriodByUserIds({
      userIds,
      initialDate: startDate,
      finalDate: endDate
    }),
    matchedUsers.length > 0
      ? punchRecordModel.findManyByPisList({
          companyId,
          pisList: matchedUsers.map(({ pis }) => pis)
        })
      : [],
    userEmploymentRepository.findManyByUserIds(userIds)
  ])

  const justifications: TInputData<Justification>[] = []
  const reviewedJustifications: TImportReview['justifications'] = {
    created: [],
    skipped: [],
    unchanged: 0
  }
  for (const { userName, code, ...period } of reportJustifications) {
    const user = matches.get(userName)!
    const { userId, typeId, startDate, endDate, startTime, endTime, note } =
      justificationCreateSchema.parse({
        ...period,
        companyId,
        userId: user.id,
        typeId: codes.typesByCode.get(code)?.id
      })
    const justification = {
      userId,
      typeId,
      startDate,
      endDate,
      startTime,
      endTime,
      note
    }
    const reviewed: TReviewJustification = {
      name: user.name,
      typeName: typeNames.get(typeId) ?? '',
      startDate,
      endDate,
      startTime,
      endTime
    }
    const overlapping = findOverlappingJustification(
      justification,
      savedJustifications.filter(({ userId }) => userId === user.id)
    )
    if (!overlapping) {
      justifications.push(justification)
      reviewedJustifications.created.push(reviewed)
    } else if (isSameJustification(justification, overlapping)) {
      reviewedJustifications.unchanged++
    } else {
      reviewedJustifications.skipped.push(reviewed)
    }
  }

  const toTreatedPunch = (
    employeeName: string,
    datetime: Date,
    treatment: TPunchTreatment,
    motive: string
  ): { companyId: string; pis: string; datetime: Date; reason: string } => ({
    companyId,
    pis: matches.get(employeeName)!.pis,
    datetime,
    reason: punchReasons.reasonsByMotive.get(
      `${treatment}|${getMotiveKey(motive)}`
    )!.name
  })
  const punchRecordPlan = planPunchRecords({
    included: report.punchRecords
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
      ),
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

  const previousDismissals = new Map(
    employments.map(({ userId, dismissalDate }) => [userId, dismissalDate])
  )
  const usersById = new Map(matchedUsers.map((user) => [user.id, user]))
  const updates = getUsersToUpdate(
    matches,
    report.users,
    previousDismissals
  ).map((update) => ({
    update,
    changes: listFieldChanges(usersById.get(update.id)!, update)
  }))
  const changedUsers = updates.filter(({ changes }) => changes.length > 0)

  const pisById = new Map(savedRecords.map(({ id, pis }) => [id, pis]))
  const countByPis = (pisList: (string | undefined)[]): Map<string, number> => {
    const counts = new Map<string, number>()
    for (const pis of pisList) {
      if (pis) counts.set(pis, (counts.get(pis) ?? 0) + 1)
    }
    return counts
  }
  const punchCounts = {
    created: countByPis(punchRecordPlan.create.map(({ pis }) => pis)),
    updated: countByPis(
      punchRecordPlan.updateReasons.map(({ id }) => pisById.get(id))
    ),
    disregarded: countByPis(
      punchRecordPlan.disregard.map(({ id }) => pisById.get(id))
    ),
    unchanged: countByPis(punchRecordPlan.unchanged.map(({ pis }) => pis)),
    notFound: countByPis(
      punchRecordPlan.skippedDisregards.map(({ pis }) => pis)
    )
  }

  // A report without the registration keeps the saved one
  const { registration } = report.company
  const review: Omit<TImportReview, 'token'> = {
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
      .map(({ id, name, pis }) => ({
        userId: id,
        name,
        created: punchCounts.created.get(pis) ?? 0,
        updated: punchCounts.updated.get(pis) ?? 0,
        disregarded: punchCounts.disregarded.get(pis) ?? 0,
        unchanged: punchCounts.unchanged.get(pis) ?? 0,
        notFound: punchCounts.notFound.get(pis) ?? 0
      }))
      .filter(
        ({ created, updated, disregarded, unchanged, notFound }) =>
          created + updated + disregarded + unchanged + notFound > 0
      ),
    justifications: reviewedJustifications,
    schedules: {
      created: shiftPatterns.map(({ key, name }) => ({
        name,
        users: links.filter(
          ({ data }) =>
            'shiftPatternKey' in data && data.shiftPatternKey === key
        ).length
      })),
      changes: links.map(
        ({ user, shiftPatternName, data, ended, removed }) => ({
          userId: user.id,
          name: user.name,
          link: {
            shiftPatternName,
            startDate: data.startDate,
            endDate: data.endDate
          },
          ended: ended.map((link) => toReviewLink(link)),
          removed: removed.map((link) => ({
            ...toReviewLink(link),
            adjustedDays: adjustedDays.get(link.id) ?? 0
          }))
        })
      ),
      kept: matchedUsers.length - links.length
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
        justifications,
        codeMappings: codes.codeMappings,
        reasonMappings: punchReasons.reasonMappings
      })
    )
    .digest('hex')

  return {
    ...summary,
    unresolved: null,
    plan: {
      review: { ...review, token },
      savedRecords,
      usersToUpdate: changedUsers.map(({ update }) => update),
      punchRecordPlan,
      shiftPatterns,
      links,
      justifications,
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
  const { company, format } = params
  const { plan } = await planImport(params)
  if (plan?.review.token !== reviewToken) throw new ImportReviewOutdatedError()
  const {
    review: { companyRegistration },
    savedRecords,
    usersToUpdate,
    punchRecordPlan,
    shiftPatterns,
    links,
    justifications,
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
          pis,
          datetime,
          reason = null
        } = createIncludedSchema.parse(record)
        return {
          data: { companyId, pis, datetime, reason, origin: 'included' },
          event: toEvent({ action: 'include', datetime, reason })
        }
      }),
      treatedPunchRecords: [
        ...punchRecordPlan.updateReasons.map(({ id, reason }) => ({
          id,
          data: { reason },
          event: toEvent({
            action: 'update',
            datetime: savedById.get(id)!.datetime,
            reason,
            previousReason: getImportedPunchReason(format)
          })
        })),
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
      codeMappings,
      reasonMappings,
      justifications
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
        )
    }
  )
  // The report may fill the CPF of an employee the device saved without one
  await accountModel.createEmployeeAccounts(company.id)
}
