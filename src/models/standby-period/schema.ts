import { z } from 'zod'

import { TIME_PATTERN } from '@/infra/time'

import { STANDBY_TYPES } from './utils'

const requiredTimeSchema = z
  .string({ error: 'Informe o horário' })
  .regex(TIME_PATTERN, 'Informe o horário no formato hh:mm')

const dataSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4({ error: 'Selecione o funcionário' }),
  type: z.enum(STANDBY_TYPES, { error: 'Selecione o tipo' }),
  startDate: z.iso.date({ error: 'Informe uma data válida' }),
  startTime: requiredTimeSchema,
  endDate: z.iso.date({ error: 'Informe uma data válida' }),
  endTime: requiredTimeSchema,
  mealFacility: z.enum(['true', 'false']).default('true'),
  note: z.string().trim().default('')
})

type TData = z.infer<typeof dataSchema>

const toDatetime = (date: string, time: string): Date =>
  new Date(`${date}T${time}:00.000Z`)

const validatePeriod = (
  { startDate, startTime, endDate, endTime }: TData,
  context: z.RefinementCtx
): void => {
  if (toDatetime(endDate, endTime) > toDatetime(startDate, startTime)) return
  context.addIssue({
    code: 'custom',
    path: [endDate < startDate ? 'endDate' : 'endTime'],
    message: 'O fim deve ser depois do início'
  })
}

const toPersistedData = <T extends TData>({
  startDate,
  startTime,
  endDate,
  endTime,
  mealFacility,
  note,
  ...data
}: T): Omit<
  T,
  'startDate' | 'startTime' | 'endDate' | 'endTime' | 'mealFacility' | 'note'
> & {
  startsAt: Date
  endsAt: Date
  mealFacility: boolean
  note: string | null
} => ({
  ...data,
  startsAt: toDatetime(startDate, startTime),
  endsAt: toDatetime(endDate, endTime),
  mealFacility: data.type === 'on-call' || mealFacility === 'true',
  note: note === '' ? null : note
})

export const createSchema = dataSchema
  .superRefine(validatePeriod)
  .transform(toPersistedData)

export const updateSchema = dataSchema
  .safeExtend({ id: z.uuidv4() })
  .superRefine(validatePeriod)
  .transform(toPersistedData)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findMonthSchema = z.object({
  companyId: z.uuidv4(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
})
