import { z } from 'zod'

import { AUDIT_ENTITY_TYPES } from './utils'

// The filters come from the URL, so a value the page doesn't know is left out instead of refused
const ignoreInvalid = <T extends z.ZodType>(schema: T): z.ZodOptional<T> =>
  z.preprocess(
    (value) => (schema.safeParse(value).success ? value : undefined),
    schema.optional()
  ) as unknown as z.ZodOptional<T>

export const findManySchema = z.object({
  companyId: z.uuidv4(),
  initialDate: ignoreInvalid(z.iso.date()),
  finalDate: ignoreInvalid(z.iso.date()),
  actorName: ignoreInvalid(z.string().trim().min(1)),
  userId: ignoreInvalid(z.uuidv4()),
  entityType: ignoreInvalid(z.enum(AUDIT_ENTITY_TYPES)),
  page: ignoreInvalid(z.coerce.number().int().min(1))
})
