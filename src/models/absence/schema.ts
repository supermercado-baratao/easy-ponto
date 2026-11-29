import { z } from 'zod'

export const applyRestSchema = z
  .object({
    companyId: z.uuidv4(),
    userId: z.uuidv4(),
    date: z.iso.date(),
    restDate: z.iso.date({
      error: 'Selecione a folga que vira dia de trabalho'
    })
  })
  .refine(({ date, restDate }) => date.slice(0, 7) === restDate.slice(0, 7), {
    path: ['restDate'],
    message: 'Selecione uma folga do mesmo mês da falta'
  })

export const findRestBalancesSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  months: z.array(z.string().regex(/^\d{4}-\d{2}$/))
})

export const companyIdSchema = z.uuidv4()
