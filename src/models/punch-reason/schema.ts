import { z } from 'zod'

import { REASON_MAX_LENGTH } from '@/models/punch-record/utils'

const dataSchema = z.object({
  companyId: z.uuidv4(),
  name: z
    .string()
    .trim()
    .min(1, 'Informe o nome')
    .max(
      REASON_MAX_LENGTH,
      `O nome deve ter até ${REASON_MAX_LENGTH} caracteres`
    ),
  description: z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value?.length ? value : null)),
  inclusion: z.stringbool().default(false),
  disregard: z.stringbool().default(false)
})

const hasTreatment = ({
  inclusion,
  disregard
}: Pick<z.infer<typeof dataSchema>, 'inclusion' | 'disregard'>): boolean =>
  inclusion || disregard

const treatmentError = {
  path: ['inclusion'],
  message: 'Marque ao menos um uso'
}

export const createSchema = dataSchema.refine(hasTreatment, treatmentError)

export const updateSchema = dataSchema
  .safeExtend({ id: z.uuidv4() })
  .refine(hasTreatment, treatmentError)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findManyByCompanyIdSchema = z.uuidv4()
