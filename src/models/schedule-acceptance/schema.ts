import { z } from 'zod'

import { NOTE_MAX_LENGTH } from './utils'

export const scheduleAcceptanceKeySchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  date: z.iso.date()
})

export const scheduleAcceptanceSchema = scheduleAcceptanceKeySchema
  .extend({
    note: z.string().trim().max(NOTE_MAX_LENGTH).default('')
  })
  .transform(({ note, ...data }) => ({
    ...data,
    note: note === '' ? null : note
  }))
