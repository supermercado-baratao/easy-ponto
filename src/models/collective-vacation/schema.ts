import { z } from 'zod'

import { yearSchema } from '@/models/holiday/schema'
import { getVacationLength } from '@/models/vacation-plan/utils'

import { MAX_COLLECTIVE_DAYS, MIN_COLLECTIVE_DAYS } from './utils'

const DATE_ERROR = { error: 'Informe uma data válida' }

const optionalIdSchema = z
  .union([z.uuidv4(), z.literal('')])
  .nullish()
  .transform((value) => (value === '' || value === undefined ? null : value))

const dataSchema = z.object({
  companyId: z.uuidv4(),
  groupId: optionalIdSchema,
  startDate: z.iso.date(DATE_ERROR),
  endDate: z.iso.date(DATE_ERROR),
  vacationTypeId: z.uuidv4({ error: 'Selecione o tipo das férias' }),
  leaveTypeId: optionalIdSchema
})

const validateLength = (
  dates: Pick<z.infer<typeof dataSchema>, 'startDate' | 'endDate'>,
  context: z.RefinementCtx
): void => {
  if (dates.endDate < dates.startDate) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'A data final deve ser igual ou depois da inicial'
    })
    return
  }
  const days = getVacationLength(dates)
  if (days < MIN_COLLECTIVE_DAYS || days > MAX_COLLECTIVE_DAYS) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: `As férias coletivas têm de ${MIN_COLLECTIVE_DAYS} a ${MAX_COLLECTIVE_DAYS} dias, e essas datas somam ${days}`
    })
  }
}

export const createSchema = dataSchema.superRefine(validateLength)

export const updateSchema = dataSchema
  .extend({ id: z.uuidv4() })
  .superRefine(validateLength)

export const previewSchema = dataSchema
  .extend({ id: z.uuidv4().optional() })
  .superRefine(validateLength)

export const removeSchema = z.object({
  companyId: z.uuidv4(),
  id: z.uuidv4()
})

export const findManyByYearSchema = z.object({
  companyId: z.uuidv4(),
  year: yearSchema
})
