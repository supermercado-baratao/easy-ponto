import { z } from 'zod'

import { timeSchema, timeToMinutes } from '@/infra/time'

import {
  DAY_KINDS,
  getOvertimeBandFieldName,
  MAX_BREAK_SHIFT,
  MAX_EXTRA_MINUTES,
  MAX_EXTRA_MINUTES_DAYS,
  MAX_OVERTIME_PERCENTAGE,
  MAX_PAID_BREAK,
  MAX_TOLERANCE,
  MIN_BREAK_LIMIT,
  MIN_OVERTIME_PERCENTAGE,
  OVERTIME_BAND_INDEXES,
  type TDayKind
} from './utils'

const toleranceSchema = z.coerce
  .number({ error: 'Informe os minutos' })
  .int('Informe um número inteiro de minutos')
  .min(0, 'Informe zero ou mais minutos')
  .max(MAX_TOLERANCE, `Informe no máximo ${MAX_TOLERANCE} minutos`)

const durationSchema = timeSchema
  .refine((value) => value !== '', { message: 'Informe a duração' })
  .transform(timeToMinutes)
  .refine((minutes) => minutes > 0, {
    message: 'Informe uma duração maior que zero'
  })

export const journeyRulesSchema = z
  .object({
    companyId: z.uuidv4(),
    punchTolerance: toleranceSchema,
    dailyTolerance: toleranceSchema,
    maxLunch: durationSchema,
    maxContinuousWork: durationSchema,
    minBreak: durationSchema.refine((minutes) => minutes >= MIN_BREAK_LIMIT, {
      message: `Informe pelo menos ${MIN_BREAK_LIMIT} minutos`
    }),
    minRestBetweenJourneys: durationSchema,
    maxDailyOvertime: durationSchema,
    maxBreakShift: z.coerce
      .number({ error: 'Informe os minutos' })
      .int('Informe um número inteiro de minutos')
      .min(1, 'Informe pelo menos 1 minuto')
      .max(MAX_BREAK_SHIFT, `Informe no máximo ${MAX_BREAK_SHIFT} minutos`),
    maxPaidBreak: z.coerce
      .number({ error: 'Informe os minutos' })
      .int('Informe um número inteiro de minutos')
      .min(1, 'Informe pelo menos 1 minuto')
      .max(MAX_PAID_BREAK, `Informe no máximo ${MAX_PAID_BREAK} minutos`),
    extraMinutesLimit: z
      .string()
      .trim()
      .transform((value) => (value === '' ? null : Number(value)))
      .pipe(
        z
          .number({ error: 'Informe os minutos' })
          .int('Informe um número inteiro de minutos')
          .min(1, 'Informe pelo menos 1 minuto ou deixe em branco')
          .max(
            MAX_EXTRA_MINUTES,
            `Informe no máximo ${MAX_EXTRA_MINUTES} minutos`
          )
          .nullable()
      ),
    extraMinutesMinDays: z.coerce
      .number({ error: 'Informe os dias' })
      .int('Informe um número inteiro de dias')
      .min(1, 'Informe pelo menos 1 dia')
      .max(
        MAX_EXTRA_MINUTES_DAYS,
        `Informe no máximo ${MAX_EXTRA_MINUTES_DAYS} dias`
      )
  })
  .refine(
    ({ punchTolerance, dailyTolerance }) =>
      !toleranceSchema.safeParse(punchTolerance).success ||
      dailyTolerance >= punchTolerance,
    {
      path: ['dailyTolerance'],
      message: 'A tolerância do dia deve ser pelo menos a da batida'
    }
  )
  .refine(({ minBreak, maxLunch }) => !(maxLunch > 0) || minBreak <= maxLunch, {
    path: ['minBreak'],
    message: 'O intervalo mínimo deve ser no máximo a pausa máxima'
  })

const percentageSchema = z.coerce
  .number({ error: 'Informe o adicional' })
  .int('Informe um número inteiro')
  .min(
    MIN_OVERTIME_PERCENTAGE,
    `Informe pelo menos ${MIN_OVERTIME_PERCENTAGE}%, o mínimo da Constituição`
  )
  .max(MAX_OVERTIME_PERCENTAGE, `Informe no máximo ${MAX_OVERTIME_PERCENTAGE}%`)

type TBand = { dayKind: TDayKind; upTo: number | null; percentage: number }

type TBandIssue = { path: [string]; message: string }

const parseDayKind = (
  data: Record<string, unknown>,
  dayKind: TDayKind
): { bands: TBand[]; issues: TBandIssue[] } => {
  const fieldName = (index: number, field: 'upTo' | 'percentage'): string =>
    getOvertimeBandFieldName(dayKind, index, field)
  const indexes = OVERTIME_BAND_INDEXES.filter(
    (index) => data[fieldName(index, 'percentage')] !== undefined
  )
  if (indexes.length === 0) {
    return {
      bands: [],
      issues: [
        { path: [fieldName(1, 'percentage')], message: 'Informe o adicional' }
      ]
    }
  }

  const bands: TBand[] = []
  const issues: TBandIssue[] = []
  let previousUpTo = 0
  for (const [position, index] of indexes.entries()) {
    const percentage = percentageSchema.safeParse(
      data[fieldName(index, 'percentage')] || undefined
    )
    if (!percentage.success) {
      issues.push({
        path: [fieldName(index, 'percentage')],
        message: percentage.error.issues[0].message
      })
    }

    const isLast = position === indexes.length - 1
    let upTo: number | null = null
    if (!isLast) {
      const value = data[fieldName(index, 'upTo')] ?? ''
      const duration = durationSchema.safeParse(value)
      if (value === '') {
        issues.push({
          path: [fieldName(index, 'upTo')],
          message: 'Informe o limite da faixa'
        })
      } else if (!duration.success) {
        issues.push({
          path: [fieldName(index, 'upTo')],
          message: duration.error.issues[0].message
        })
      } else if (duration.data <= previousUpTo) {
        issues.push({
          path: [fieldName(index, 'upTo')],
          message: 'O limite deve ser maior que o da faixa anterior'
        })
      } else {
        upTo = duration.data
        previousUpTo = duration.data
      }
    }

    if (percentage.success) {
      bands.push({ dayKind, upTo, percentage: percentage.data })
    }
  }
  return { bands, issues }
}

export const overtimeBandsSchema = z
  .looseObject({ companyId: z.uuidv4() })
  .superRefine((data, context) => {
    for (const dayKind of DAY_KINDS) {
      for (const issue of parseDayKind(data, dayKind).issues) {
        context.addIssue({ code: 'custom', ...issue })
      }
    }
  })
  .transform((data) => ({
    companyId: data.companyId,
    overtimeBands: DAY_KINDS.flatMap(
      (dayKind) => parseDayKind(data, dayKind).bands
    )
  }))

export const companyIdSchema = z.uuidv4()
