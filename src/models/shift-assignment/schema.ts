import { z } from 'zod'

import { TIME_FIELDS, type TTimeField } from '@/constants/time'
import { timeSchema } from '@/infra/time'
import { parseDayTimes } from '@/models/shift-pattern/schema'
import { isDayOff, MAX_CYCLE_LENGTH } from '@/models/shift-pattern/utils'

import { SHIFT_ADJUSTMENT_KINDS } from './utils'

const optionalDateSchema = z
  .union([z.literal(''), z.iso.date({ error: 'Informe uma data válida' })])
  .optional()
  .transform((value) => (value === undefined || value === '' ? null : value))

const assignmentShape = {
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  shiftPatternId: z.uuidv4({ error: 'Selecione a escala' }),
  startDate: z.iso.date({ error: 'Informe a data de início' }),
  endDate: optionalDateSchema,
  cycleStartDay: z.coerce
    .number({ error: 'Selecione o dia do ciclo' })
    .int('Selecione o dia do ciclo')
    .min(1, 'Selecione o dia do ciclo')
    .max(MAX_CYCLE_LENGTH, 'Selecione o dia do ciclo')
}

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

const cycleStartDaySchema = z.coerce.number().int().min(1).max(MAX_CYCLE_LENGTH)

// Each employee keeps a cycle day of their own, which is what gives each one a different day off (#294)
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
    cycleStartDays: z.array(z.string()).default([])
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
    const missing = data.userIds.some(
      (_, index) =>
        !cycleStartDaySchema.safeParse(data.cycleStartDays[index] ?? '').success
    )
    if (missing) {
      context.addIssue({
        code: 'custom',
        path: ['cycleStartDays'],
        message: 'Selecione o dia do ciclo de cada funcionário marcado'
      })
    }
  })
  .transform(({ userIds, cycleStartDays, ...data }) => ({
    ...data,
    assignments: userIds.map((userId, index) => ({
      userId,
      cycleStartDay: cycleStartDaySchema.parse(cycleStartDays[index])
    }))
  }))

export const updateSchema = z
  .object({ id: z.uuidv4(), ...assignmentShape })
  .superRefine(refinePeriod)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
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

export const saveAdjustmentSchema = z
  .object({
    companyId: z.uuidv4(),
    userId: z.uuidv4(),
    date: z.iso.date({ error: 'Informe a data' }),
    kind: z.enum(SHIFT_ADJUSTMENT_KINDS, { error: 'Selecione o ajuste' }),
    shiftAssignmentId: z
      .union([z.literal(''), z.uuidv4()])
      .optional()
      .transform((value) =>
        value === undefined || value === '' ? null : value
      ),
    ...timeFieldsShape
  })
  .superRefine((data, context) => {
    if (data.kind === 'work' && data.shiftAssignmentId === null) {
      context.addIssue({
        code: 'custom',
        path: ['shiftAssignmentId'],
        message: 'Selecione a escala'
      })
    }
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
  })
  .transform(
    ({ companyId, userId, date, kind, shiftAssignmentId, ...times }) => {
      const parsed = kind === 'custom' ? parseDayTimes(times) : null
      const day =
        parsed && 'day' in parsed
          ? parsed.day
          : (Object.fromEntries(
              TIME_FIELDS.map((field) => [field, null])
            ) as Record<TTimeField, null>)
      return {
        companyId,
        userId,
        date,
        kind,
        shiftAssignmentId: kind === 'work' ? shiftAssignmentId : null,
        origin: 'manual' as const,
        linkedDate: null,
        employeeRequestId: null,
        ...day
      }
    }
  )

export const removeAdjustmentSchema = removeSchema
