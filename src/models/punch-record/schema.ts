import { isPIS } from 'validation-br'
import { z } from 'zod'

import { PIS_LENGTH } from '@/constants/length'
import { dayjs } from '@/infra/dayjs'
import { TIME_PATTERN } from '@/infra/time'

import { REASON_MAX_LENGTH } from './utils'

const isValidDate = (date: string): boolean => dayjs(date).isValid()

const pisSchema = z
  .string()
  .refine((value) => isPIS(value) || value.length === PIS_LENGTH, {
    message: `PIS inválido`
  })

const dateSchema = z.string().refine((value) => isValidDate(value), {
  message: 'Data deve estar no formato yyyy-mm-dd'
})

export const createNonExistentInAfdSchema = z.object({
  companyId: z.uuid(),
  pis: pisSchema,
  datetime: z.coerce.date()
})

// A punch outside the AFD was included by the company, so it keeps the reason
export const createIncludedSchema = createNonExistentInAfdSchema.extend({
  reason: z.string().trim().min(1).max(REASON_MAX_LENGTH).nullish()
})

export const createManyIncludedSchema = z.array(createIncludedSchema).nonempty()

const afdFieldsSchema = z.object({
  afdDatetime: z.coerce.date(),
  nsr: z.number().int().positive(),
  deviceId: z.uuidv4(),
  registrationType: z.string().length(1),
  hexadecimalCheckDigit: z.string().length(4)
})

export const createManyExistentsInAfdSchema = z
  .array(createNonExistentInAfdSchema.and(afdFieldsSchema))
  .nonempty()

export const updateSchema = z.object({
  id: z.uuidv4(),
  datetime: z.coerce.date()
})

export const updateManySchema = z.array(updateSchema).nonempty()

export const findManyParamsSchema = z.object({
  companyId: z.uuid(),
  pis: pisSchema.nullish(),
  initialDate: dateSchema.nullish(),
  finalDate: dateSchema.nullish()
})

export const findManyByDayParamsSchema = z.object({
  companyId: z.uuid(),
  pis: pisSchema,
  initialDate: dateSchema,
  finalDate: dateSchema
})

const reasonIdSchema = z.uuidv4({ error: 'Selecione o motivo' })

const timeOfDaySchema = z
  .string({ error: 'Informe o horário' })
  .regex(TIME_PATTERN, 'Informe o horário no formato hh:mm')

// The action takes the actor from the session, never from the client (#197)
const actorSchema = {
  actorId: z.string().min(1),
  actorName: z.string().min(1)
}

export const includeSchema = z.object({
  ...actorSchema,
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  date: z.iso.date({ error: 'Informe uma data válida' }),
  time: timeOfDaySchema,
  reasonId: reasonIdSchema
})

export const updateIncludedSchema = includeSchema
  .omit({ userId: true })
  .extend({
    id: z.uuidv4()
  })

export const disregardSchema = z.object({
  ...actorSchema,
  id: z.uuidv4(),
  companyId: z.uuidv4(),
  reasonId: reasonIdSchema
})

export const recordReferenceSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const treatmentReferenceSchema =
  recordReferenceSchema.extend(actorSchema)

export const findHistoryParamsSchema = z.object({
  companyId: z.uuidv4(),
  pisList: z.array(pisSchema),
  recordIds: z.array(z.string()),
  initialDate: dateSchema,
  finalDate: dateSchema
})
