import { z } from 'zod'

import { monthSchema } from '@/models/workload-calendar/schema'

import { COMMENT_MAX_LENGTH } from './utils'

const commentSchema = z
  .string()
  .trim()
  .max(COMMENT_MAX_LENGTH, `Escreva até ${COMMENT_MAX_LENGTH} caracteres`)
  .nullish()
  .transform((value) => (value?.length ? value : null))

export const sendSchema = z.object({
  companyId: z.uuidv4(),
  month: monthSchema,
  // Without the list, every employee of the month's time sheet who has an account
  userIds: z.array(z.uuidv4()).optional()
})

export const findMonthSchema = z.object({
  companyId: z.uuidv4(),
  month: monthSchema
})

export const companySchema = z.object({ companyId: z.uuidv4() })

// The employee comes from the session, never from the client, like the requests of /meu-ponto (#227)
export const userSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4()
})

export const answerSchema = z
  .object({
    companyId: z.uuidv4(),
    userId: z.uuidv4(),
    month: monthSchema,
    agreed: z.stringbool(),
    comment: commentSchema,
    // The hash of the time sheet the employee was shown, so an answer never covers data they didn't see
    hash: z.string().regex(/^[\da-f]{64}$/)
  })
  .refine(({ agreed, comment }) => agreed || !!comment, {
    path: ['comment'],
    message: 'Diga o que está errado no espelho'
  })

export const findSignedSchema = z.object({
  companyId: z.uuidv4(),
  months: z.array(monthSchema),
  userIds: z.array(z.uuidv4()).optional()
})
