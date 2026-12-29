import { z } from 'zod'

import { TIME_FIELDS, type TTimeField } from '@/constants/time'
import { timeSchema } from '@/infra/time'
import { parseDayTimes } from '@/models/shift-pattern/schema'
import {
  DAYS_PER_WEEK,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MAX_ROTATION_STAGES,
  MAX_WEEKS,
  type TCycleDayTimes
} from '@/models/shift-pattern/utils'

import { SHIFT_ADJUSTMENT_KINDS, type TShiftAdjustmentKind } from './utils'

const optionalDateSchema = z
  .union([z.literal(''), z.iso.date({ error: 'Informe uma data válida' })])
  .optional()
  .transform((value) => (value === undefined || value === '' ? null : value))

const toOptionalNumber = (value: number | '' | undefined): number | null =>
  value === undefined || value === '' ? null : value

// The model reads the pattern's kind: a cycle in days takes the cycle day, and a weekly pattern the week,
// with the weekday of the start (#299)
const cycleStartDaySchema = z
  .union([z.literal(''), z.coerce.number().int().min(1).max(MAX_CYCLE_LENGTH)])
  .optional()
  .transform(toOptionalNumber)

const startWeekSchema = z
  .union([z.literal(''), z.coerce.number().int().min(1).max(MAX_WEEKS)])
  .optional()
  .transform(toOptionalNumber)

// The model reads whether the pattern has a monthly rotation, which takes the stage of the start (#300)
const rotationStageSchema = z
  .union([
    z.literal(''),
    z.coerce.number().int().min(1).max(MAX_ROTATION_STAGES)
  ])
  .optional()
  .transform(toOptionalNumber)

const monthSchema = z
  .string({ error: 'Informe o mês' })
  .regex(/^\d{4}-\d{2}$/, 'Informe o mês')
  .transform((month) => `${month}-01`)

const daysOffSchema = z
  .array(
    z.coerce
      .number()
      .int()
      .min(0)
      .max(DAYS_PER_WEEK - 1)
  )
  .default([])
  .transform((weekdays) => [...new Set(weekdays)].toSorted((a, b) => a - b))
  .refine((weekdays) => weekdays.length < DAYS_PER_WEEK, {
    message: 'Deixe ao menos um dia da semana sem folga fixa'
  })

const assignmentShape = {
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  shiftPatternId: z.uuidv4({ error: 'Selecione a escala' }),
  startDate: z.iso.date({ error: 'Informe a data de início' }),
  endDate: optionalDateSchema,
  cycleStartDay: cycleStartDaySchema,
  startWeek: startWeekSchema,
  rotationStage: rotationStageSchema,
  daysOff: daysOffSchema
}

// The start of a link without the employee and the end, which the report import knows (#342)
export const linkStartSchema = z.object(assignmentShape).pick({
  shiftPatternId: true,
  startDate: true,
  cycleStartDay: true,
  startWeek: true,
  rotationStage: true,
  daysOff: true
})

const refinePeriod = (
  { startDate, endDate }: { startDate: string; endDate: string | null },
  context: z.RefinementCtx
): void => {
  if (endDate !== null && endDate < startDate) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'O fim deve ser depois do início'
    })
  }
}

export const createSchema = z.object(assignmentShape).superRefine(refinePeriod)

// A link with its end, which the report import fills the past with (#345)
export const linkPeriodSchema = linkStartSchema
  .extend({ endDate: optionalDateSchema })
  .superRefine(refinePeriod)

export const periodDatesSchema = z
  .object(assignmentShape)
  .pick({ startDate: true, endDate: true, daysOff: true })
  .superRefine(refinePeriod)

const toDaysOff = (value: string | undefined): string[] =>
  value ? value.split(',').filter(Boolean) : []

// Each employee keeps a cycle day (or week) and fixed days off of their own, which is what gives each one
// a different day off (#294, #299). A list of lists doesn't fit the form data, so each employee's days off
// come joined by commas
export const createManySchema = z
  .object({
    companyId: assignmentShape.companyId,
    shiftPatternId: assignmentShape.shiftPatternId,
    startDate: assignmentShape.startDate,
    endDate: optionalDateSchema,
    closeCurrent: z.stringbool().default(false),
    userIds: z
      .array(z.uuidv4(), { error: 'Marque ao menos um funcionário' })
      .min(1, 'Marque ao menos um funcionário'),
    cycleStartDays: z.array(z.string()).default([]),
    startWeeks: z.array(z.string()).default([]),
    rotationStages: z.array(z.string()).default([]),
    userDaysOff: z.array(z.string()).default([])
  })
  .superRefine((data, context) => {
    refinePeriod(data, context)
    if (new Set(data.userIds).size !== data.userIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['userIds'],
        message: 'Um funcionário foi marcado mais de uma vez'
      })
    }
    for (const [path, list, schema] of [
      ['cycleStartDays', data.cycleStartDays, cycleStartDaySchema],
      ['startWeeks', data.startWeeks, startWeekSchema],
      ['rotationStages', data.rotationStages, rotationStageSchema]
    ] as const) {
      if (
        data.userIds.some(
          (_, index) => !schema.safeParse(list[index] ?? '').success
        )
      ) {
        context.addIssue({
          code: 'custom',
          path: [path],
          message: 'Selecione um valor da lista'
        })
      }
    }
    if (
      data.userIds.some(
        (_, index) =>
          !daysOffSchema.safeParse(toDaysOff(data.userDaysOff[index])).success
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['userDaysOff'],
        message: 'Deixe ao menos um dia da semana sem folga fixa'
      })
    }
  })
  .transform(
    ({
      userIds,
      cycleStartDays,
      startWeeks,
      rotationStages,
      userDaysOff,
      ...data
    }) => ({
      ...data,
      assignments: userIds.map((userId, index) => ({
        userId,
        cycleStartDay: cycleStartDaySchema.parse(cycleStartDays[index] ?? ''),
        startWeek: startWeekSchema.parse(startWeeks[index] ?? ''),
        rotationStage: rotationStageSchema.parse(rotationStages[index] ?? ''),
        daysOff: daysOffSchema.parse(toDaysOff(userDaysOff[index]))
      }))
    })
  )

export const updateSchema = z
  .object({ id: z.uuidv4(), ...assignmentShape })
  .superRefine(refinePeriod)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

const stageSchema = z.coerce
  .number({ error: 'Selecione a etapa' })
  .int('Selecione a etapa')
  .min(1, 'Selecione a etapa')
  .max(MAX_ROTATION_STAGES, 'Selecione a etapa')

// From the month on, the link is in the stage, kept or changed without ending it (#300)
export const saveStageSchema = z.object({
  companyId: z.uuidv4(),
  assignmentId: z.uuidv4(),
  month: monthSchema,
  stage: stageSchema
})

export const removeStageSchema = removeSchema

// Two employees swap their stages from a month, and an optional last month gives each one back the
// stage they would be in after it (#300)
export const swapStagesSchema = z
  .object({
    companyId: z.uuidv4(),
    shiftPatternId: z.uuidv4(),
    firstAssignmentId: z.uuidv4({ error: 'Selecione o funcionário' }),
    secondAssignmentId: z.uuidv4({ error: 'Selecione o funcionário' }),
    month: monthSchema,
    finalMonth: z
      .union([z.literal(''), monthSchema])
      .optional()
      .transform((value) =>
        value === undefined || value === '' ? null : value
      )
  })
  .superRefine((data, context) => {
    if (data.firstAssignmentId === data.secondAssignmentId) {
      context.addIssue({
        code: 'custom',
        path: ['secondAssignmentId'],
        message: 'Selecione outro funcionário'
      })
    }
    if (data.finalMonth !== null && data.finalMonth < data.month) {
      context.addIssue({
        code: 'custom',
        path: ['finalMonth'],
        message: 'O último mês deve ser a partir do primeiro'
      })
    }
  })

export const findManyByUserIdParamsSchema = z.object({
  userId: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findCompanyDaysParamsSchema = z
  .object({
    companyId: z.uuidv4(),
    initialDate: z.iso.date(),
    finalDate: z.iso.date()
  })
  .refine(({ initialDate, finalDate }) => initialDate <= finalDate, {
    message: 'O fim deve ser depois do início'
  })

export const findUserDaysParamsSchema = z
  .object({
    userId: z.uuidv4(),
    companyId: z.uuidv4(),
    initialDate: z.iso.date(),
    finalDate: z.iso.date()
  })
  .refine(({ initialDate, finalDate }) => initialDate <= finalDate, {
    message: 'O fim deve ser depois do início'
  })

const timeFieldsShape = Object.fromEntries(
  TIME_FIELDS.map((field) => [field, timeSchema])
) as Record<TTimeField, typeof timeSchema>

const adjustmentDayShape = {
  companyId: z.uuidv4(),
  date: z.iso.date({ error: 'Informe a data' }),
  kind: z.enum(SHIFT_ADJUSTMENT_KINDS, { error: 'Selecione o ajuste' }),
  ...timeFieldsShape
}

type TAdjustmentTimes = Record<TTimeField, z.output<typeof timeSchema>>

const refineAdjustmentTimes = (
  data: TAdjustmentTimes & { kind: TShiftAdjustmentKind },
  context: z.RefinementCtx
): void => {
  if (data.kind !== 'custom') return
  const parsed = parseDayTimes(data)
  if ('field' in parsed) {
    context.addIssue({
      code: 'custom',
      path: [parsed.field],
      message: parsed.message
    })
  } else if (isDayOff(parsed.day)) {
    context.addIssue({
      code: 'custom',
      path: ['entry1'],
      message: 'Informe os horários do dia'
    })
  }
}

const toAdjustmentDay = (
  kind: TShiftAdjustmentKind,
  times: TAdjustmentTimes
): TCycleDayTimes => {
  const parsed = kind === 'custom' ? parseDayTimes(times) : null
  return parsed && 'day' in parsed
    ? parsed.day
    : (Object.fromEntries(TIME_FIELDS.map((field) => [field, null])) as Record<
        TTimeField,
        null
      >)
}

const MANUAL_ADJUSTMENT = {
  origin: 'manual' as const,
  linkedDate: null,
  employeeRequestId: null
}

export const saveAdjustmentSchema = z
  .object({
    ...adjustmentDayShape,
    userId: z.uuidv4(),
    shiftAssignmentId: z
      .union([z.literal(''), z.uuidv4()])
      .optional()
      .transform((value) =>
        value === undefined || value === '' ? null : value
      )
  })
  .superRefine((data, context) => {
    if (data.kind === 'work' && data.shiftAssignmentId === null) {
      context.addIssue({
        code: 'custom',
        path: ['shiftAssignmentId'],
        message: 'Selecione a escala'
      })
    }
    refineAdjustmentTimes(data, context)
  })
  .transform(
    ({ companyId, userId, date, kind, shiftAssignmentId, ...times }) => ({
      companyId,
      userId,
      date,
      kind,
      shiftAssignmentId: kind === 'work' ? shiftAssignmentId : null,
      ...MANUAL_ADJUSTMENT,
      ...toAdjustmentDay(kind, times)
    })
  )

// The link of each employee comes from the one in effect on the day, so the batch takes none (#322)
export const saveAdjustmentsSchema = z
  .object({
    ...adjustmentDayShape,
    userIds: z
      .array(z.uuidv4())
      .min(1, { error: 'Marque pelo menos um funcionário' })
      // No box checked sends no field, and the list still must say so
      .prefault([])
  })
  .superRefine(refineAdjustmentTimes)
  .transform(({ companyId, userIds, date, kind, ...times }) => ({
    companyId,
    userIds,
    adjustment: {
      date,
      kind,
      ...MANUAL_ADJUSTMENT,
      ...toAdjustmentDay(kind, times)
    }
  }))

export const removeAdjustmentSchema = removeSchema
