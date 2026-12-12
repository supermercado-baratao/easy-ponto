import { z } from 'zod'

import { TIME_PATTERN } from '@/infra/time'

import { EMPLOYEE_REQUEST_STATUSES, NOTE_MAX_LENGTH } from './utils'

const noteSchema = z
  .string()
  .trim()
  .max(NOTE_MAX_LENGTH, `Escreva até ${NOTE_MAX_LENGTH} caracteres`)
  .nullish()
  .transform((value) => (value?.length ? value : null))

// The employee comes from the session, never from the client (#227)
const employeeSchema = {
  companyId: z.uuidv4(),
  userId: z.uuidv4()
}

export const punchInclusionSchema = z.object({
  ...employeeSchema,
  date: z.iso.date({ error: 'Informe uma data válida' }),
  time: z
    .string({ error: 'Informe o horário' })
    .regex(TIME_PATTERN, 'Informe o horário no formato hh:mm'),
  reasonId: z.uuidv4({ error: 'Selecione o motivo' }),
  note: noteSchema
})

export const absenceJustificationSchema = z
  .object({
    ...employeeSchema,
    typeId: z.uuidv4({ error: 'Selecione o tipo' }),
    startDate: z.iso.date({ error: 'Informe uma data válida' }),
    endDate: z.iso.date({ error: 'Informe uma data válida' }),
    note: noteSchema
  })
  .refine(({ startDate, endDate }) => endDate >= startDate, {
    path: ['endDate'],
    message: 'A data final deve ser igual ou depois da inicial'
  })

export const cancelSchema = z.object({
  ...employeeSchema,
  id: z.uuidv4()
})

export const approveSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const refuseSchema = approveSchema.extend({
  reviewNote: z
    .string({ error: 'Informe o motivo da recusa' })
    .trim()
    .min(1, 'Informe o motivo da recusa')
    .max(NOTE_MAX_LENGTH, `Escreva até ${NOTE_MAX_LENGTH} caracteres`)
})

export const findManyByCompanySchema = z.object({
  companyId: z.uuidv4(),
  status: z.enum(EMPLOYEE_REQUEST_STATUSES).nullish()
})

export const findManyByUserSchema = z.object(employeeSchema)
