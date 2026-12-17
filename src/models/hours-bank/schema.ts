import { z } from 'zod'

import { HOURS_BANK_ORDERS } from './utils'

const MINUTES_PATTERN = /^([+-])?(\d{1,4}):([0-5]\d)$/

const minutesSchema = z
  .string()
  .trim()
  .regex(MINUTES_PATTERN, 'Informe as horas no formato hh:mm ou -hh:mm')
  .transform((value) => {
    const [, sign, hours, minutes] = MINUTES_PATTERN.exec(value) ?? []
    const total = Number(hours) * 60 + Number(minutes)
    return sign === '-' ? -total : total
  })
  .refine((minutes) => minutes !== 0, 'O ajuste não pode ser zero')

const adjustmentDataSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  date: z.iso.date({ error: 'Informe uma data válida' }),
  minutes: minutesSchema,
  reason: z.string().trim().min(1, 'Informe o motivo')
})

export const createAdjustmentSchema = adjustmentDataSchema

export const updateAdjustmentSchema = adjustmentDataSchema.safeExtend({
  id: z.uuidv4()
})

export const removeAdjustmentSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

const PAYMENT_PATTERN = /^(\d{1,4}):([0-5]\d)$/

const paymentDataSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  date: z.iso.date({ error: 'Informe uma data válida' }),
  minutes: z
    .string()
    .trim()
    .regex(PAYMENT_PATTERN, 'Informe as horas no formato hh:mm')
    .transform((value) => {
      const [, hours, minutes] = PAYMENT_PATTERN.exec(value) ?? []
      return Number(hours) * 60 + Number(minutes)
    })
    .refine((minutes) => minutes > 0, 'Informe um tempo maior que zero'),
  note: z
    .string()
    .trim()
    .optional()
    .transform((note) => (note === undefined || note === '' ? null : note))
})

export const createPaymentSchema = paymentDataSchema

export const updatePaymentSchema = paymentDataSchema.safeExtend({
  id: z.uuidv4()
})

export const removePaymentSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

const periodSchema = z.object({
  companyId: z.uuidv4(),
  initialDate: z.iso.date(),
  finalDate: z.iso.date()
})

export const generateSchema = z.object({
  companyId: z.uuidv4(),
  initialDate: z.string().optional(),
  finalDate: z.string().optional(),
  order: z
    .string()
    .optional()
    .transform(
      (order) => HOURS_BANK_ORDERS.find((value) => value === order) ?? 'balance'
    )
})

export const closeSchema = periodSchema.refine(
  ({ initialDate, finalDate }) => initialDate <= finalDate,
  {
    path: ['finalDate'],
    message: 'A data final deve ser igual ou depois da inicial'
  }
)

export const terminationSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  // A readmitted employee keeps the termination of each contract, so the date says which one (#182)
  date: z.iso.date()
})

export const reopenSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const statementSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4().optional(),
  initialDate: z.string().optional(),
  finalDate: z.string().optional()
})

export const userStatementSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  closingId: z.uuidv4()
})

export const startSchema = z.object({
  companyId: z.uuidv4(),
  date: z.iso.date({ error: 'Informe uma data válida' })
})
