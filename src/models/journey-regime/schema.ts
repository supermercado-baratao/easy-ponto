import { z } from 'zod'

import { durationSchema, TIME_PATTERN, timeToMinutes } from '@/infra/time'
import { UNBANDED_PERCENTAGE } from '@/models/journey/utils'
import { MAX_PAID_BREAK } from '@/models/journey-rules/utils'
import { DISMISSAL_REASONS } from '@/models/user/utils'

import {
  ABSENCE_FALLBACKS,
  ABSENCE_TREATMENTS,
  BANK_BASES,
  EXCEPTION_BASES,
  getBankDeadlineModes,
  getOvertimePolicy,
  HOLIDAY_REST_MODES,
  HOLIDAY_SCHEDULES,
  HOLIDAY_TREATMENTS,
  MAX_BANK_BALANCE_LIMIT,
  MAX_BANK_DEADLINE_DAYS,
  MAX_BANK_DEADLINE_MONTHS,
  MAX_COMPENSATION_RATIO,
  MAX_NIGHT_PERCENTAGE,
  MAX_SUNDAY_REST_INTERVAL,
  MAX_WEEKLY_RESTS,
  MIN_COMPENSATION_RATIO,
  NO_EXCEPTION,
  OVERTIME_DESTINATIONS,
  PART_TIME_OVERTIME_DESTINATIONS,
  type TBankBasis,
  type TBankDeadlineMode,
  type THoursBankUse,
  toTerminationNegativeBalances,
  type TOvertimePolicy,
  usesHoursBank,
  WEEKLY_LIMIT_MODES,
  WEEKLY_REST_LOSSES,
  WEEKLY_REST_MODES
} from './utils'

const MINUTES_PER_WEEK = 7 * 24 * 60

const MINUTES_PER_DAY = 24 * 60

const optionalDurationSchema = (
  example: string
): z.ZodType<number | null, string | undefined> =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, context) => {
      if (!value) return null
      const result = durationSchema(
        MINUTES_PER_DAY,
        '24:00',
        example
      ).safeParse(value)
      if (result.success) return result.data
      for (const { message } of result.error.issues) {
        context.addIssue({ code: 'custom', message })
      }
      return z.NEVER
    })

const balanceLimitSchema = durationSchema(
  MAX_BANK_BALANCE_LIMIT,
  `${MAX_BANK_BALANCE_LIMIT / 60}:00`,
  '40:00'
)

const BALANCE_LIMIT_FIELDS = ['bankCeiling', 'bankFloor'] as const

const parseBalanceLimit = (value: string | undefined): number | null => {
  if (!value) return null
  const result = balanceLimitSchema.safeParse(value)
  return result.success ? result.data : null
}

const countSchema = (max: number, unit: string): z.ZodCoercedNumber =>
  z.coerce
    .number({ error: `Informe o número de ${unit}` })
    .int('Informe um número inteiro')
    .min(1, 'Informe pelo menos 1')
    .max(max, `Informe no máximo ${max}`)

const RATIO_PATTERN = /^\d+([.,]\d{1,2})?$/

const parseRatio = (value: string): number | null => {
  if (!RATIO_PATTERN.test(value)) return null
  const ratio = Number(value.replace(',', '.'))
  return ratio >= MIN_COMPENSATION_RATIO && ratio <= MAX_COMPENSATION_RATIO
    ? ratio
    : null
}

const toPolicies = ({
  policyPercentages,
  policyRatios,
  paidPercentages
}: {
  policyPercentages: number[]
  policyRatios: string[]
  paidPercentages: number[]
}): TOvertimePolicy[] =>
  policyPercentages.map((percentage, index) => ({
    percentage,
    paid: paidPercentages.includes(percentage),
    ratio: parseRatio(policyRatios[index] ?? '') ?? MIN_COMPENSATION_RATIO
  }))

const parseTime = (value: string | undefined): number | null =>
  value && TIME_PATTERN.test(value) ? timeToMinutes(value) : null

const parseNightPercentage = (value: string | undefined): number | null => {
  const percentage = Number(value)
  return value &&
    Number.isSafeInteger(percentage) &&
    percentage >= 1 &&
    percentage <= MAX_NIGHT_PERCENTAGE
    ? percentage
    : null
}

const parsePaidBreakMax = (value: string | undefined): number | null => {
  const minutes = Number(value)
  return value &&
    Number.isSafeInteger(minutes) &&
    minutes >= 1 &&
    minutes <= MAX_PAID_BREAK
    ? minutes
    : null
}

const BANK_BASIS_ARTICLES: Record<TBankBasis, string> = {
  collective: 'no acordo ou convenção coletiva (CLT, art. 59, § 2º)',
  'written-individual': 'no acordo individual escrito (CLT, art. 59, § 5º)',
  'same-month': 'na compensação no mesmo mês (CLT, art. 59, § 6º)'
}

const parseBankBasis = (value: string | undefined): TBankBasis | null =>
  BANK_BASES.find((basis) => basis === value) ?? null

const parseBankDeadlineMode = (
  basis: TBankBasis,
  value: string | undefined
): TBankDeadlineMode | null => {
  const modes = getBankDeadlineModes(basis)
  // The same month basis has a single deadline, which the form doesn't ask for
  return modes.length === 1
    ? modes[0]
    : (modes.find((mode) => mode === value) ?? null)
}

const parseBankDeadlineMonths = (
  basis: TBankBasis,
  value: string | undefined
): number | null => {
  const months = Number(value)
  return value &&
    Number.isSafeInteger(months) &&
    months >= 1 &&
    months <= MAX_BANK_DEADLINE_MONTHS[basis]
    ? months
    : null
}

const parseBankDeadlineDays = (
  basis: TBankBasis,
  value: string | undefined
): number | null => {
  const days = Number(value)
  return value &&
    Number.isSafeInteger(days) &&
    days >= 1 &&
    days <= MAX_BANK_DEADLINE_DAYS[basis]
    ? days
    : null
}

const toBankDeadline = (
  version: THoursBankUse,
  {
    bankBasis,
    bankDeadlineMode,
    bankDeadlineMonths,
    bankDeadlineDays
  }: {
    bankBasis: string | undefined
    bankDeadlineMode: string | undefined
    bankDeadlineMonths: string | undefined
    bankDeadlineDays: string | undefined
  }
): {
  bankBasis: TBankBasis | null
  bankDeadlineMode: TBankDeadlineMode | null
  bankDeadlineMonths: number | null
  bankDeadlineDays: number | null
} => {
  const basis = usesHoursBank(version) ? parseBankBasis(bankBasis) : null
  const mode = basis && parseBankDeadlineMode(basis, bankDeadlineMode)
  return {
    bankBasis: basis,
    bankDeadlineMode: mode,
    bankDeadlineMonths:
      basis && mode === 'months'
        ? parseBankDeadlineMonths(basis, bankDeadlineMonths)
        : null,
    bankDeadlineDays:
      basis && mode === 'days'
        ? parseBankDeadlineDays(basis, bankDeadlineDays)
        : null
  }
}

const formatPercentage = (percentage: number): string =>
  percentage === UNBANDED_PERCENTAGE ? 'sem adicional' : `de ${percentage}%`

const dataSchema = z
  .object({
    companyId: z.uuidv4(),
    startDate: z.iso.date({ error: 'Informe a data' }),
    dailyLimit: durationSchema(24 * 60, '24:00', '08:00'),
    weeklyLimit: durationSchema(MINUTES_PER_WEEK, '168:00', '42:00'),
    weeklyLimitMode: z.enum(WEEKLY_LIMIT_MODES, {
      error: 'Selecione como medir o limite semanal'
    }),
    weeklyRests: countSchema(MAX_WEEKLY_RESTS, 'descansos'),
    weeklyRestMode: z.enum(WEEKLY_REST_MODES, {
      error: 'Selecione como contar os descansos'
    }),
    sundayRestInterval: countSchema(MAX_SUNDAY_REST_INTERVAL, 'semanas'),
    womenSundayRestInterval: countSchema(MAX_SUNDAY_REST_INTERVAL, 'semanas'),
    overtimeDestination: z.enum(OVERTIME_DESTINATIONS, {
      error: 'Selecione o destino da hora extra'
    }),
    policyPercentages: z.array(z.coerce.number().int().min(0)).default([]),
    policyRatios: z.array(z.string().trim()).default([]),
    paidPercentages: z.array(z.coerce.number().int().min(0)).default([]),
    bankBasis: z.string().trim().optional(),
    bankDeadlineMode: z.string().trim().optional(),
    bankDeadlineMonths: z.string().trim().optional(),
    bankDeadlineDays: z.string().trim().optional(),
    bankCeiling: z.string().trim().optional(),
    bankFloor: z.string().trim().optional(),
    absenceTreatment: z.enum(ABSENCE_TREATMENTS, {
      error: 'Selecione o tratamento da falta injustificada'
    }),
    absenceFallback: z.string().trim().optional(),
    holidaySchedule: z
      .union([z.literal(''), z.enum(HOLIDAY_SCHEDULES)], {
        error: 'Selecione a escala no feriado'
      })
      .optional()
      .transform((value = '') => (value === '' ? null : value)),
    holidayTreatment: z.enum(HOLIDAY_TREATMENTS, {
      error: 'Selecione o tratamento do feriado trabalhado'
    }),
    holidayRestMode: z.string().trim().optional(),
    holidayRestMinutes: optionalDurationSchema('08:00'),
    holidayLimit: optionalDurationSchema('05:00'),
    discountedReasons: z
      .array(
        z.enum(DISMISSAL_REASONS, {
          error: 'Selecione os motivos do desligamento'
        })
      )
      .default([]),
    nightWork: z.stringbool().default(false),
    nightStart: z.string().trim().optional(),
    nightEnd: z.string().trim().optional(),
    nightReducedHour: z.stringbool().default(false),
    nightPercentage: z.string().trim().optional(),
    nightExtension: z.stringbool().default(false),
    partTimeOvertimeDestination: z
      .enum(PART_TIME_OVERTIME_DESTINATIONS, {
        error: 'Selecione o destino da hora extra do tempo parcial'
      })
      .default('pay'),
    exceptionBasis: z
      .enum([NO_EXCEPTION, ...EXCEPTION_BASES], {
        error: 'Selecione a base do registro por exceção'
      })
      .default(NO_EXCEPTION)
      .transform((basis) => (basis === NO_EXCEPTION ? null : basis)),
    paidBreaks: z.stringbool().default(false),
    paidBreakMax: z.string().trim().optional(),
    weeklyRestLoss: z
      .enum(WEEKLY_REST_LOSSES, {
        error: 'Selecione o que tira o descanso semanal remunerado'
      })
      .default('absence')
  })
  .refine(
    ({ dailyLimit, weeklyLimit }) =>
      typeof dailyLimit !== 'number' || weeklyLimit >= dailyLimit,
    {
      path: ['weeklyLimit'],
      message: 'O limite semanal deve ser pelo menos o diário'
    }
  )
  .superRefine((data, context) => {
    const overtimePolicies = toPolicies(data)
    const invalidRatio = overtimePolicies.find(
      ({ percentage }, index) =>
        parseRatio(data.policyRatios[index] ?? '') === null &&
        !getOvertimePolicy(
          { overtimeDestination: data.overtimeDestination, overtimePolicies },
          percentage
        ).paid
    )
    if (invalidRatio) {
      context.addIssue({
        code: 'custom',
        path: ['policyRatios'],
        message: `Informe a proporção da hora extra ${formatPercentage(invalidRatio.percentage)} entre ${MIN_COMPENSATION_RATIO} e ${MAX_COMPENSATION_RATIO}, por exemplo 1,5`
      })
    }

    if (usesHoursBank(data)) {
      // Checked only with the bank, since the form keeps the hidden fields of a version without it
      for (const field of BALANCE_LIMIT_FIELDS) {
        const value = data[field]
        if (!value) continue
        const issues = balanceLimitSchema.safeParse(value).error?.issues ?? []
        for (const { message } of issues) {
          context.addIssue({ code: 'custom', path: [field], message })
        }
      }
      const basis = parseBankBasis(data.bankBasis)
      if (basis === null) {
        context.addIssue({
          code: 'custom',
          path: ['bankBasis'],
          message: 'Selecione a base do banco de horas'
        })
      } else if (parseBankDeadlineMode(basis, data.bankDeadlineMode) === null) {
        context.addIssue({
          code: 'custom',
          path: ['bankDeadlineMode'],
          message: 'Selecione o prazo do banco de horas'
        })
      } else if (
        parseBankDeadlineMode(basis, data.bankDeadlineMode) === 'months' &&
        parseBankDeadlineMonths(basis, data.bankDeadlineMonths) === null
      ) {
        context.addIssue({
          code: 'custom',
          path: ['bankDeadlineMonths'],
          message: `Informe um número inteiro de meses entre 1 e ${MAX_BANK_DEADLINE_MONTHS[basis]} ${BANK_BASIS_ARTICLES[basis]}`
        })
      } else if (
        parseBankDeadlineMode(basis, data.bankDeadlineMode) === 'days' &&
        parseBankDeadlineDays(basis, data.bankDeadlineDays) === null
      ) {
        context.addIssue({
          code: 'custom',
          path: ['bankDeadlineDays'],
          message: `Informe um número inteiro de dias entre 1 e ${MAX_BANK_DEADLINE_DAYS[basis]} ${BANK_BASIS_ARTICLES[basis]}`
        })
      }
    }

    if (
      data.absenceTreatment === 'rest' &&
      ABSENCE_FALLBACKS.every((fallback) => fallback !== data.absenceFallback)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['absenceFallback'],
        message: 'Selecione o tratamento quando não houver folga a usar'
      })
    }

    if (data.nightWork) {
      const nightStart = parseTime(data.nightStart)
      const nightEnd = parseTime(data.nightEnd)
      for (const [path, time] of [
        ['nightStart', nightStart],
        ['nightEnd', nightEnd]
      ] as const) {
        if (time === null) {
          context.addIssue({
            code: 'custom',
            path: [path],
            message: 'Informe o horário'
          })
        }
      }
      if (nightStart !== null && nightStart === nightEnd) {
        context.addIssue({
          code: 'custom',
          path: ['nightEnd'],
          message: 'O fim deve ser diferente do início'
        })
      }
      if (parseNightPercentage(data.nightPercentage) === null) {
        context.addIssue({
          code: 'custom',
          path: ['nightPercentage'],
          message: `Informe um percentual inteiro entre 1 e ${MAX_NIGHT_PERCENTAGE}`
        })
      }
    }

    if (data.paidBreaks && parsePaidBreakMax(data.paidBreakMax) === null) {
      context.addIssue({
        code: 'custom',
        path: ['paidBreakMax'],
        message: `Informe um número inteiro de minutos entre 1 e ${MAX_PAID_BREAK}`
      })
    }

    if (data.holidayTreatment !== 'rest') return
    if (HOLIDAY_REST_MODES.every((mode) => mode !== data.holidayRestMode)) {
      context.addIssue({
        code: 'custom',
        path: ['holidayRestMode'],
        message: 'Selecione a duração da folga creditada'
      })
    } else if (
      data.holidayRestMode === 'fixed' &&
      data.holidayRestMinutes === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['holidayRestMinutes'],
        message: 'Informe a duração da folga creditada'
      })
    }
  })
  .transform(
    ({
      policyPercentages,
      policyRatios,
      paidPercentages,
      bankBasis,
      bankDeadlineMode,
      bankDeadlineMonths,
      bankDeadlineDays,
      bankCeiling,
      bankFloor,
      absenceFallback,
      holidayRestMode,
      holidayRestMinutes,
      nightStart,
      nightEnd,
      nightReducedHour,
      nightPercentage,
      nightExtension,
      discountedReasons,
      paidBreaks,
      paidBreakMax,
      ...data
    }) => {
      const usesBank = usesHoursBank({ ...data, absenceFallback })
      const restMode =
        data.holidayTreatment === 'rest'
          ? (holidayRestMode as (typeof HOLIDAY_REST_MODES)[number])
          : null
      return {
        ...data,
        overtimePolicies: toPolicies({
          policyPercentages,
          policyRatios,
          paidPercentages
        }),
        ...toBankDeadline(
          { ...data, absenceFallback },
          {
            bankBasis,
            bankDeadlineMode,
            bankDeadlineMonths,
            bankDeadlineDays
          }
        ),
        bankCeiling: usesBank ? parseBalanceLimit(bankCeiling) : null,
        bankFloor: usesBank ? parseBalanceLimit(bankFloor) : null,
        absenceFallback:
          data.absenceTreatment === 'rest'
            ? (absenceFallback as (typeof ABSENCE_FALLBACKS)[number])
            : null,
        holidayRestMode: restMode,
        holidayRestMinutes: restMode === 'fixed' ? holidayRestMinutes : null,
        nightStart: data.nightWork ? parseTime(nightStart) : null,
        nightEnd: data.nightWork ? parseTime(nightEnd) : null,
        nightReducedHour: data.nightWork ? nightReducedHour : null,
        nightPercentage: data.nightWork
          ? parseNightPercentage(nightPercentage)
          : null,
        nightExtension: data.nightWork ? nightExtension : null,
        terminationNegativeBalances:
          toTerminationNegativeBalances(discountedReasons),
        paidBreakMax: paidBreaks ? parsePaidBreakMax(paidBreakMax) : null
      }
    }
  )

export const createSchema = dataSchema

export const updateSchema = z.intersection(
  z.object({ id: z.uuidv4() }),
  dataSchema
)

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findInEffectSchema = z.object({
  companyId: z.uuidv4(),
  date: z.iso.date()
})

export const companyIdSchema = z.uuidv4()
