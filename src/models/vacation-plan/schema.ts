import { z } from 'zod'

import { yearSchema } from '@/models/holiday/schema'

const DATE_ERROR = { error: 'Informe uma data válida' }

export const findManyByYearSchema = z.object({
  companyId: z.uuidv4(),
  year: yearSchema
})

const datesSchema = z.object({
  startDate: z.iso.date(DATE_ERROR),
  endDate: z.iso.date(DATE_ERROR)
})

const isEndAfterStart = ({
  startDate,
  endDate
}: z.infer<typeof datesSchema>): boolean => endDate >= startDate

const END_DATE_ERROR = {
  path: ['endDate'],
  message: 'A data final deve ser igual ou depois da inicial'
}

export const createSchema = datesSchema
  .extend({
    companyId: z.uuidv4(),
    userId: z.uuidv4(),
    acquisitionStart: z.iso.date()
  })
  .refine(isEndAfterStart, END_DATE_ERROR)

export const updateSchema = datesSchema
  .extend({ companyId: z.uuidv4(), id: z.uuidv4() })
  .refine(isEndAfterStart, END_DATE_ERROR)

export const removeSchema = z.object({
  companyId: z.uuidv4(),
  id: z.uuidv4()
})

export const setSaleSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  acquisitionStart: z.iso.date(),
  sold: z.stringbool().or(z.boolean())
})

export const registerJustificationSchema = removeSchema.extend({
  typeId: z.uuidv4({ error: 'Selecione o tipo' }),
  note: z.string().trim().default('')
})
