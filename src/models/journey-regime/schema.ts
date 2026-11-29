import { z } from 'zod'

import {
  MAX_SUNDAY_REST_INTERVAL,
  MAX_WEEKLY_RESTS,
  WEEKLY_LIMIT_MODES
} from './utils'

const MINUTES_PER_WEEK = 7 * 24 * 60

// The weekly limit passes 24 hours, which an input of type time can't hold
const DURATION_PATTERN = /^(\d{1,3}):([0-5]\d)$/

const durationSchema = (
  max: number,
  maxLabel: string,
  example: string
): z.ZodType<number, string> =>
  z
    .string({ error: 'Informe a duração' })
    .trim()
    .refine((value) => value !== '', {
      message: 'Informe a duração',
      abort: true
    })
    .refine((value) => DURATION_PATTERN.test(value), {
      message: `Informe em horas e minutos, por exemplo ${example}`,
      abort: true
    })
    .transform((value) => {
      const [hours, minutes] = value.split(':').map(Number)
      return hours * 60 + minutes
    })
    .refine((minutes) => minutes > 0, {
      message: 'Informe uma duração maior que zero'
    })
    .refine((minutes) => minutes <= max, {
      message: `Informe no máximo ${maxLabel}`
    })

const countSchema = (max: number, unit: string): z.ZodCoercedNumber =>
  z.coerce
    .number({ error: `Informe o número de ${unit}` })
    .int('Informe um número inteiro')
    .min(1, 'Informe pelo menos 1')
    .max(max, `Informe no máximo ${max}`)

const dataSchema = z
  .object({
    companyId: z.uuidv4(),
    startDate: z.iso.date({ error: 'Informe a data' }),
    dailyLimit: durationSchema(24 * 60, '24:00', '08:00'),
    weeklyLimit: durationSchema(MINUTES_PER_WEEK, '168:00', '42:00'),
    weeklyLimitMode: z.enum(WEEKLY_LIMIT_MODES, {
      error: 'Selecione como medir o limite semanal'
    }),
    weeklyRests: countSchema(MAX_WEEKLY_RESTS, 'descansos'),
    sundayRestInterval: countSchema(MAX_SUNDAY_REST_INTERVAL, 'semanas'),
    womenSundayRestInterval: countSchema(MAX_SUNDAY_REST_INTERVAL, 'semanas')
  })
  .refine(
    ({ dailyLimit, weeklyLimit }) =>
      typeof dailyLimit !== 'number' || weeklyLimit >= dailyLimit,
    {
      path: ['weeklyLimit'],
      message: 'O limite semanal deve ser pelo menos o diário'
    }
  )

export const createSchema = dataSchema

export const updateSchema = z.intersection(
  z.object({ id: z.uuidv4() }),
  dataSchema
)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findInEffectSchema = z.object({
  companyId: z.uuidv4(),
  date: z.iso.date()
})

export const companyIdSchema = z.uuidv4()
