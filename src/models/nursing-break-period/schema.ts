import { z } from 'zod'

import { TIME_PATTERN, timeToMinutes } from '@/infra/time'

import { NURSING_BREAK_MINUTES } from './utils'

const dataSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4({ error: 'Selecione a funcionária' }),
  startDate: z.iso.date({ error: 'Informe uma data válida' }),
  endDate: z.iso.date({ error: 'Informe uma data válida' }),
  firstBreak: z
    .string({ error: 'Informe o horário' })
    .regex(TIME_PATTERN, 'Informe o horário no formato hh:mm'),
  secondBreak: z
    .string()
    .refine((value) => value === '' || TIME_PATTERN.test(value), {
      message: 'Informe o horário no formato hh:mm'
    })
    .default(''),
  note: z.string().trim().default('')
})

type TData = z.infer<typeof dataSchema>

const getBreakTimes = ({ firstBreak, secondBreak }: TData): number[] =>
  [firstBreak, secondBreak]
    .filter((time) => time !== '')
    .map((time) => timeToMinutes(time))

const validatePeriod = (data: TData, context: z.RefinementCtx): void => {
  if (data.endDate < data.startDate) {
    context.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'O fim deve ser no início ou depois dele'
    })
  }
  const [first, second] = getBreakTimes(data)
  if (
    second !== undefined &&
    Math.abs(second - first) < NURSING_BREAK_MINUTES
  ) {
    context.addIssue({
      code: 'custom',
      path: ['secondBreak'],
      message: `Os descansos devem começar com pelo menos ${NURSING_BREAK_MINUTES} minutos de diferença`
    })
  }
}

const toPersistedData = <T extends TData>({
  firstBreak,
  secondBreak,
  note,
  ...data
}: T): Omit<T, 'firstBreak' | 'secondBreak' | 'note'> & {
  breakTimes: number[]
  note: string | null
} => ({
  ...data,
  breakTimes: getBreakTimes({
    firstBreak,
    secondBreak,
    note,
    ...data
  }).toSorted((a, b) => a - b),
  note: note === '' ? null : note
})

export const createSchema = dataSchema
  .superRefine(validatePeriod)
  .transform(toPersistedData)

export const updateSchema = dataSchema
  .safeExtend({ id: z.uuidv4() })
  .superRefine(validatePeriod)
  .transform(toPersistedData)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})
