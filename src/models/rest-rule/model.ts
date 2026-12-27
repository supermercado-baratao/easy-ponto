import { z } from 'zod'

import type {
  RestRule,
  ShiftAdjustment,
  TRestRuleWithRelations
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { buildAuditEvent, type TAuditActor } from '@/models/audit-event/utils'
import { createHolidayOffCheck, findHoliday } from '@/models/holiday/utils'
import { restRestrictionModel } from '@/models/rest-restriction/model'
import type { TShiftAdjustmentInput } from '@/models/shift-assignment/utils'
import { isInactiveUser } from '@/models/user/utils'
import { holidayRepository } from '@/repositories/holiday-repository'
import { journeyRegimeRepository } from '@/repositories/journey-regime-repository'
import { restRuleRepository } from '@/repositories/rest-rule-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { shiftPatternRepository } from '@/repositories/shift-pattern-repository'
import { userRepository } from '@/repositories/user-repository'

import { RestRuleNotFoundError } from './errors'
import {
  companyIdSchema,
  createSchema,
  periodSchema,
  planMonthsSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TRestGenerateResult,
  TRestPlan,
  TRestPreview,
  TRestRuleCreateData,
  TRestRulePeriodParams,
  TRestRulePlanMonthsParams,
  TRestRuleRemoveParams,
  TRestRuleUpdateData
} from './types'
import {
  isSameRestRuleName,
  planRestMonth,
  toRestRuleInput,
  type TRuleAdjustment
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

type TPlanAdjustment = TShiftAdjustmentInput &
  Pick<ShiftAdjustment, 'userId' | 'origin'>

const throwFieldError = (
  path: string,
  message: string,
  input: unknown
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

const validateRule = async ({
  id,
  companyId,
  name,
  shiftPatternIds,
  excludedUserIds
}: {
  id?: string
  companyId: string
  name: string
  shiftPatternIds: string[]
  excludedUserIds: string[]
}): Promise<void> => {
  const [rules, patterns, users] = await Promise.all([
    restRuleRepository.findManyByCompanyId(companyId),
    shiftPatternRepository.findManyByCompanyId(companyId),
    userRepository.findManyByCompanyId(companyId)
  ])
  const others = rules.filter((rule) => rule.id !== id)
  if (others.some((rule) => isSameRestRuleName(rule.name, name))) {
    throwFieldError('name', 'Já existe uma regra com esse nome', name)
  }
  const patternIds = new Set(patterns.map((pattern) => pattern.id))
  if (shiftPatternIds.some((patternId) => !patternIds.has(patternId))) {
    throwFieldError(
      'shiftPatternIds',
      'Uma das escalas não foi encontrada',
      shiftPatternIds
    )
  }
  const userIds = new Set(users.map((user) => user.id))
  if (excludedUserIds.some((userId) => !userIds.has(userId))) {
    throwFieldError(
      'excludedUserIds',
      'Um dos funcionários não foi encontrado',
      excludedUserIds
    )
  }
  for (const rule of others) {
    const taken = rule.shiftPatterns.find(({ shiftPatternId }) =>
      shiftPatternIds.includes(shiftPatternId)
    )
    if (!taken) continue
    const pattern = patterns.find(({ id }) => id === taken.shiftPatternId)
    throwFieldError(
      'shiftPatternIds',
      pattern
        ? `A escala ${pattern.name} já segue a regra ${rule.name}`
        : `Uma das escalas já segue a regra ${rule.name}`,
      shiftPatternIds
    )
  }
}

const findRule = async (params: {
  id: string
  companyId: string
}): Promise<TRestRuleWithRelations> => {
  const rule = await restRuleRepository.findUnique(params)
  if (!rule) {
    throw new RestRuleNotFoundError(
      `RestRule ${params.id} not found in company ${params.companyId}`
    )
  }
  return rule
}

const findManyByCompanyId = async (
  companyId: string
): Promise<TRestRuleWithRelations[]> =>
  await restRuleRepository.findManyByCompanyId(companyIdSchema.parse(companyId))

const create = async (data: TRestRuleCreateData): Promise<RestRule> => {
  const validData = createSchema.parse(data)
  await validateRule(validData)
  return await restRuleRepository.save(validData)
}

const update = async (data: TRestRuleUpdateData): Promise<RestRule> => {
  const validData = updateSchema.parse(data)
  await findRule(validData)
  await validateRule(validData)
  return await restRuleRepository.save(validData)
}

const remove = async (params: TRestRuleRemoveParams): Promise<RestRule> => {
  const validParams = removeSchema.parse(params)
  const rule = await findRule(validParams)
  await restRuleRepository.remove(rule.id)
  return rule
}

const getPeriod = (
  month: string
): { initialDate: string; finalDate: string } => {
  const first = dayjs(`${month}-01`)
  return {
    initialDate: first.format(DATE_FORMAT),
    finalDate: first.endOf('month').format(DATE_FORMAT)
  }
}

// `override` replaces the saved adjustments of its days, so a swap not saved yet is planned as if it were (#228)
const planMonths = async (
  params: TRestRulePlanMonthsParams,
  override: TPlanAdjustment[] = []
): Promise<TRestPlan> => {
  const { companyId, months } = planMonthsSchema.parse(params)
  const periods = months.map((month) => ({ month, ...getPeriod(month) }))
  const [rules, holidays, regimeVersions, users, restrictions] =
    await Promise.all([
      restRuleRepository.findManyByCompanyId(companyId),
      holidayRepository.findManyByCompanyId(companyId),
      journeyRegimeRepository.findManyByCompanyId(companyId),
      userRepository.findManyByCompanyId(companyId),
      restRestrictionModel.findInputsByCompanyId(companyId)
    ])
  const activeUsers = users.filter((user) => !isInactiveUser(user))
  const activeIds = activeUsers.map(({ id }) => id)
  const firstDay = dayjs(periods[0].initialDate)
  const lastDay = dayjs(periods.at(-1)!.finalDate)
  const [assignments, savedAdjustments] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds(activeIds),
    shiftAssignmentRepository.findAdjustmentsByUserIds({
      userIds: activeIds,
      initialDate: firstDay.subtract(1, 'day').format(DATE_FORMAT),
      finalDate: lastDay.add(1, 'day').format(DATE_FORMAT)
    })
  ])
  const overridden = new Set(
    override.map(({ userId, date }) => `${userId}:${date}`)
  )
  const adjustments: TPlanAdjustment[] = [
    ...savedAdjustments.filter(
      ({ userId, date }) => !overridden.has(`${userId}:${date}`)
    ),
    ...override
  ]
  const ruleInputs = rules.map((rule) => toRestRuleInput(rule))
  const isHoliday = (date: string): boolean => !!findHoliday(date, holidays)
  const isHolidayOff = createHolidayOffCheck(holidays, regimeVersions)
  const assignmentsByUserId = Map.groupBy(assignments, ({ userId }) => userId)
  const adjustmentsByUserId = Map.groupBy(adjustments, ({ userId }) => userId)
  const planUsers = activeIds.map((userId) => ({
    userId,
    assignments: assignmentsByUserId.get(userId) ?? [],
    adjustments: adjustmentsByUserId.get(userId) ?? []
  }))
  return {
    users,
    activeUsers,
    rules,
    restrictions,
    holidays,
    months: periods.map(({ month, initialDate, finalDate }) => ({
      month,
      initialDate,
      finalDate,
      ...planRestMonth({
        rules: ruleInputs,
        restrictions,
        isHoliday,
        isHolidayOff,
        initialDate,
        finalDate,
        users: planUsers
      })
    }))
  }
}

const computeMoves = async (
  params: TRestRulePeriodParams
): Promise<
  TRestPreview & { userIds: string[]; adjustments: TRuleAdjustment[] }
> => {
  const { companyId, month } = periodSchema.parse(params)
  const { users, activeUsers, months } = await planMonths({
    companyId,
    months: [month]
  })
  const [{ initialDate, finalDate, moves, adjustments }] = months
  const names = new Map(activeUsers.map(({ id, name }) => [id, name]))
  return {
    initialDate,
    finalDate,
    userIds: users.map(({ id }) => id),
    adjustments,
    moves: moves.map((move) => ({
      ...move,
      userName: names.get(move.userId) ?? ''
    }))
  }
}

const preview = async (
  params: TRestRulePeriodParams
): Promise<TRestPreview> => {
  const { initialDate, finalDate, moves } = await computeMoves(params)
  return { initialDate, finalDate, moves }
}

const generate = async (
  params: TRestRulePeriodParams,
  actor: TAuditActor
): Promise<TRestGenerateResult> => {
  const { companyId } = periodSchema.parse(params)
  const { initialDate, finalDate, userIds, moves, adjustments } =
    await computeMoves(params)
  const result = {
    moved: moves.filter(({ target }) => target !== null).length,
    unmoved: moves.filter(({ target }) => target === null).length
  }
  const month = dayjs(initialDate).format('MM/YYYY')
  await restRuleRepository.replaceRuleAdjustments(
    { userIds, initialDate, finalDate, adjustments },
    ({ removed, saved }) =>
      buildAuditEvent({
        actor,
        companyId,
        entityType: 'rest-rule-generation',
        entityId: initialDate.slice(0, 7),
        action: 'create',
        summary: `Folgas de ${month}`,
        after: {
          ...result,
          removedAdjustments: removed,
          savedAdjustments: saved
        }
      })
  )
  return result
}

export const restRuleModel = {
  findManyByCompanyId,
  create,
  update,
  remove,
  preview,
  generate,
  planMonths
}
