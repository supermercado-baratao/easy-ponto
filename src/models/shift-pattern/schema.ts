import { z } from 'zod'

import { TIME_FIELDS, TIME_PAIRS, type TTimeField } from '@/constants/time'
import { dayjs } from '@/infra/dayjs'
import { timeSchema, timeToMinutes } from '@/infra/time'

import {
  CYCLE_DAYS,
  DAYS_PER_MONTH,
  DAYS_PER_WEEK,
  getDayMinutes,
  getDayNormalFieldName,
  getDayTimeFieldName,
  getDayTimes,
  getPeriodOccurrence,
  getStageLabel,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MAX_ROTATION_STAGES,
  MIN_CYCLE_LENGTH,
  MIN_ROTATION_STAGES,
  MINUTES_PER_DAY,
  SHIFT_PATTERN_KINDS,
  type TCycleDay,
  type TCycleDayTimes,
  type TPeriod,
  type TShiftPatternNormalFieldName,
  type TShiftPatternTimeFieldName,
  type TVariantDay
} from './utils'

const timeFieldsShape = Object.fromEntries(
  CYCLE_DAYS.flatMap((cycleDay) =>
    TIME_PAIRS.flatMap(({ entry, exit }) => [
      [getDayTimeFieldName(cycleDay, entry), timeSchema],
      [getDayTimeFieldName(cycleDay, exit), timeSchema]
    ])
  )
) as Record<TShiftPatternTimeFieldName, typeof timeSchema>

const normalFieldsShape = Object.fromEntries(
  CYCLE_DAYS.map((cycleDay) => [
    getDayNormalFieldName(cycleDay),
    z.string().trim().default('')
  ])
) as Record<TShiftPatternNormalFieldName, z.ZodDefault<z.ZodString>>

const DURATION_PATTERN = /^(\d{1,2}):([0-5]\d)$/

// The normal load of a day, in hours and minutes, may leave part of its times as planned overtime (#300)
export const parseNormalMinutes = (
  value: string,
  day: TCycleDayTimes
): { normalMinutes: number | null } | { message: string } => {
  if (value === '' || isDayOff(day)) return { normalMinutes: null }
  const match = DURATION_PATTERN.exec(value)
  if (!match) {
    return { message: 'Informe a carga normal em horas e minutos, como 07:20' }
  }
  const minutes = Number(match[1]) * 60 + Number(match[2])
  if (minutes === 0) {
    return { message: 'Informe uma carga normal maior que zero' }
  }
  const dayMinutes = getDayMinutes(day)
  if (minutes > dayMinutes) {
    return { message: 'A carga normal não pode passar do horário do dia' }
  }
  return { normalMinutes: minutes === dayMinutes ? null : minutes }
}

const periodMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Informe o mês'),
  startDate: z.iso.date({ error: 'Informe o início do período no mês' }),
  endDate: z.iso.date({ error: 'Informe o fim do período no mês' })
})

const dayOfMonthSchema = z.coerce
  .number({ error: 'Informe o dia do mês' })
  .int('Informe um dia do mês')
  .min(1, 'Informe um dia de 1 a 31')
  .max(DAYS_PER_MONTH, 'Informe um dia de 1 a 31')

const periodSchema = z.object({
  startDay: dayOfMonthSchema,
  endDay: dayOfMonthSchema,
  months: z.array(periodMonthSchema).default([])
})

const variantDaySchema = z.object({
  cycleDay: z.coerce.number().int().min(1).max(MAX_CYCLE_LENGTH),
  entry1: timeSchema,
  exit1: timeSchema,
  entry2: timeSchema,
  exit2: timeSchema,
  entry3: timeSchema,
  exit3: timeSchema,
  normal: z.string().trim().default('')
})

const variantSchema = z.object({
  period: z.number().int().min(1).nullable(),
  stage: z.number().int().min(1).nullable(),
  days: z.array(variantDaySchema)
})

// The periods and the variants nest lists of their own, so the form sends them as JSON (#300)
const jsonListSchema = <T extends z.ZodType>(
  item: T,
  message: string
): z.ZodPipe<
  z.ZodPipe<z.ZodDefault<z.ZodString>, z.ZodTransform<unknown, string>>,
  z.ZodArray<T>
> =>
  z
    .string()
    .default('[]')
    .transform((value, context): unknown => {
      try {
        return JSON.parse(value === '' ? '[]' : value)
      } catch {
        context.addIssue({ code: 'custom', message })
        return z.NEVER
      }
    })
    .pipe(z.array(item, { error: message }))

const rotationStagesSchema = z.coerce
  .number({ error: 'Informe as etapas do revezamento' })
  .int('Informe um número inteiro de etapas')
  .refine(
    (value) =>
      value === 0 ||
      (value >= MIN_ROTATION_STAGES && value <= MAX_ROTATION_STAGES),
    `O revezamento deve ter de ${MIN_ROTATION_STAGES} a ${MAX_ROTATION_STAGES} etapas`
  )
  .default(0)

const versionShape = {
  startDate: z.iso.date({ error: 'Informe a data' }),
  cycleLength: z.coerce
    .number({ error: 'Informe os dias do ciclo' })
    .int('Informe um número inteiro de dias')
    .min(
      MIN_CYCLE_LENGTH,
      `O ciclo deve ter pelo menos ${MIN_CYCLE_LENGTH} dia`
    )
    .max(
      MAX_CYCLE_LENGTH,
      `O ciclo deve ter no máximo ${MAX_CYCLE_LENGTH} dias`
    ),
  preAssignedBreak: z.stringbool().default(false),
  rotationStages: rotationStagesSchema,
  periods: jsonListSchema(periodSchema, 'Os períodos do mês são inválidos'),
  variants: jsonListSchema(variantSchema, 'Os horários próprios são inválidos'),
  ...timeFieldsShape,
  ...normalFieldsShape
}

type TCycleTimes = { cycleLength: number } & Record<
  TShiftPatternTimeFieldName,
  string
>

type TCycleIssue = { path: [TShiftPatternTimeFieldName]; message: string }

type TParsedDay = { day: TCycleDay } | { issue: TCycleIssue }

const parseDay = (times: TCycleTimes, cycleDay: number): TParsedDay => {
  const day: TCycleDay = {
    cycleDay,
    entry1: null,
    exit1: null,
    entry2: null,
    exit2: null,
    entry3: null,
    exit3: null
  }
  let isPreviousPairFilled = true
  let firstTime: number | undefined
  let previousTime: number | undefined
  let offset = 0

  for (const pair of TIME_PAIRS) {
    const entry = getDayTimeFieldName(cycleDay, pair.entry)
    const exit = getDayTimeFieldName(cycleDay, pair.exit)
    if (times[entry] === '' && times[exit] === '') {
      isPreviousPairFilled = false
      continue
    }

    if (!isPreviousPairFilled) {
      return {
        issue: {
          path: [entry],
          message: 'Preencha os horários anteriores primeiro'
        }
      }
    }
    if (times[entry] === '')
      return { issue: { path: [entry], message: 'Informe a entrada' } }
    if (times[exit] === '')
      return { issue: { path: [exit], message: 'Informe a saída' } }

    for (const [name, field] of [
      [entry, pair.entry],
      [exit, pair.exit]
    ] as const) {
      let minutes = timeToMinutes(times[name]) + offset
      if (previousTime !== undefined && minutes <= previousTime) {
        if (minutes === previousTime || offset > 0) {
          return {
            issue: {
              path: [name],
              message: 'Horário deve ser depois do anterior'
            }
          }
        }
        offset = MINUTES_PER_DAY
        minutes += MINUTES_PER_DAY
      }
      firstTime ??= minutes
      if (minutes - firstTime >= MINUTES_PER_DAY) {
        return {
          issue: {
            path: [name],
            message: 'A jornada do dia deve durar menos de 24 horas'
          }
        }
      }
      previousTime = minutes
      day[field] = minutes
    }
  }

  return { day }
}

// A day of its own, such as an employee's adjustment, follows the rules of a cycle day
export const parseDayTimes = (
  times: Record<TTimeField, string>
): { day: TCycleDayTimes } | { field: TTimeField; message: string } => {
  const parsed = parseDay(
    {
      cycleLength: 1,
      ...Object.fromEntries(
        TIME_FIELDS.map((field) => [
          getDayTimeFieldName(1, field),
          times[field]
        ])
      )
    } as TCycleTimes,
    1
  )
  if ('day' in parsed) {
    const { entry1, exit1, entry2, exit2, entry3, exit3 } = parsed.day
    return { day: { entry1, exit1, entry2, exit2, entry3, exit3 } }
  }
  const field = TIME_FIELDS.find(
    (field) => getDayTimeFieldName(1, field) === parsed.issue.path[0]
  )!
  return { field, message: parsed.issue.message }
}

type TVersionInput = TCycleTimes &
  Partial<Record<TShiftPatternNormalFieldName, string>> & {
    rotationStages: number
    periods: z.infer<typeof periodSchema>[]
    variants: z.infer<typeof variantSchema>[]
  }

type TVersionIssue = {
  path: [TShiftPatternTimeFieldName | TShiftPatternNormalFieldName | string]
  message: string
}

export type TParsedCycleDay = TCycleDay & { normalMinutes: number | null }

// The entry of a day after a night shift may not start before its last exit
const findNightOverlap = (
  day: TCycleDayTimes,
  nextDay: TCycleDayTimes | undefined
): boolean => {
  const lastTime = getDayTimes(day).at(-1)
  return (
    lastTime !== undefined &&
    lastTime > MINUTES_PER_DAY &&
    nextDay !== undefined &&
    nextDay.entry1 !== null &&
    nextDay.entry1 + MINUTES_PER_DAY < lastTime
  )
}

const parseCycle = (
  times: TVersionInput
): { days: TParsedCycleDay[]; issues: TVersionIssue[] } => {
  const days: TParsedCycleDay[] = []
  const issues: TVersionIssue[] = []
  for (const cycleDay of CYCLE_DAYS.slice(0, times.cycleLength)) {
    const parsed = parseDay(times, cycleDay)
    if ('issue' in parsed) {
      issues.push(parsed.issue)
      continue
    }
    const normalField = getDayNormalFieldName(cycleDay)
    const normal = parseNormalMinutes(times[normalField] ?? '', parsed.day)
    if ('message' in normal) {
      issues.push({ path: [normalField], message: normal.message })
      continue
    }
    days.push({ ...parsed.day, ...normal })
  }
  if (issues.length > 0) return { days, issues }

  if (days.every(isDayOff)) {
    issues.push({
      path: [getDayTimeFieldName(1, 'entry1')],
      message: 'Informe os horários de pelo menos um dia de trabalho'
    })
  }

  for (const [index, day] of days.entries()) {
    const nextDay = days[(index + 1) % days.length]
    if (findNightOverlap(day, nextDay)) {
      issues.push({
        path: [getDayTimeFieldName(nextDay.cycleDay, 'entry1')],
        message: 'A entrada deve ser depois da última saída do dia anterior'
      })
    }
  }

  return { days, issues }
}

const formatDay = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const toPeriodLabel = (index: number): string => `Período ${index + 1}`

const toMonthStart = (month: string): string => `${month}-01`

// The days of the month each period holds by default, so two periods never share one (#300)
const listPeriodDays = ({
  startDay,
  endDay
}: Pick<TPeriod, 'startDay' | 'endDay'>): number[] =>
  endDay >= startDay
    ? Array.from(
        { length: endDay - startDay + 1 },
        (_, index) => startDay + index
      )
    : [
        ...Array.from(
          { length: DAYS_PER_MONTH - startDay + 1 },
          (_, index) => startDay + index
        ),
        ...Array.from({ length: endDay }, (_, index) => index + 1)
      ]

// A month's dates replace the occurrence that starts in it, so they may start the month before and never
// last more than two months
const MAX_PERIOD_MONTH_DAYS = 62

const toPeriods = (periods: TVersionInput['periods']): TPeriod[] =>
  periods.map(({ startDay, endDay, months }, index) => ({
    position: index + 1,
    startDay,
    endDay,
    months: months.map(({ month, startDate, endDate }) => ({
      month: toMonthStart(month),
      startDate,
      endDate
    }))
  }))

const findPeriodIssue = ({
  periods,
  variants
}: Pick<TVersionInput, 'periods' | 'variants'>): string | null => {
  const parsed = toPeriods(periods)
  for (const [index, period] of parsed.entries()) {
    const label = toPeriodLabel(index)
    if (listPeriodDays(period).length >= DAYS_PER_MONTH) {
      return `${label}: o período não pode ocupar o mês inteiro`
    }
    const others = parsed.slice(0, index)
    const days = new Set(others.flatMap((other) => listPeriodDays(other)))
    if (listPeriodDays(period).some((day) => days.has(day))) {
      return `${label}: o período tem dias de outro período`
    }
    const months = new Set<string>()
    for (const { month, startDate, endDate } of period.months) {
      const monthLabel = dayjs(month).format('MM/YYYY')
      if (months.has(month)) {
        return `${label}: o mês ${monthLabel} aparece mais de uma vez`
      }
      months.add(month)
      if (endDate < startDate) {
        return `${label}: em ${monthLabel}, o fim deve ser a partir do início`
      }
      const earliest = dayjs(month).subtract(1, 'month').format('YYYY-MM-DD')
      const latest = dayjs(month).endOf('month').format('YYYY-MM-DD')
      if (startDate < earliest || startDate > latest) {
        return `${label}: em ${monthLabel}, o período deve começar no mês ou no anterior`
      }
      if (
        dayjs(endDate).diff(dayjs(startDate), 'day') >= MAX_PERIOD_MONTH_DAYS
      ) {
        return `${label}: em ${monthLabel}, o período deve durar menos de dois meses`
      }
      for (const other of parsed) {
        if (other === period) continue
        for (const offset of [-1, 0, 1]) {
          const otherMonth = dayjs(month)
            .add(offset, 'month')
            .format('YYYY-MM-DD')
          const occurrence = getPeriodOccurrence(other, otherMonth)
          if (
            occurrence.startDate <= endDate &&
            startDate <= occurrence.endDate
          ) {
            return `${label}: de ${formatDay(startDate)} a ${formatDay(endDate)}, o período coincide com o ${toPeriodLabel(other.position - 1).toLowerCase()}`
          }
        }
      }
    }
  }
  // The days of such a period would follow the base times, so it would be saved with no effect (#325)
  const emptyPeriod = parsed.find(({ position }) =>
    variants.every(({ period }) => period !== position)
  )
  return emptyPeriod
    ? `${toPeriodLabel(emptyPeriod.position - 1)}: adicione um horário próprio para o período ou remova-o`
    : null
}

const toTimes = (
  day: z.infer<typeof variantDaySchema>
): Record<TTimeField, string> => ({
  entry1: day.entry1,
  exit1: day.exit1,
  entry2: day.entry2,
  exit2: day.exit2,
  entry3: day.entry3,
  exit3: day.exit3
})

const describeVariant = ({
  period,
  stage
}: Pick<TVariantDay, 'period' | 'stage'>): string =>
  [
    period === null ? null : toPeriodLabel(period - 1),
    stage === null ? null : `etapa ${getStageLabel(stage)}`
  ]
    .filter(Boolean)
    .join(', ')

const parseVariants = (
  input: TVersionInput,
  days: TParsedCycleDay[]
): { variantDays: TVariantDay[]; issue: string | null } => {
  const variantDays: TVariantDay[] = []
  const keys = new Set<string>()
  const workdays = days.filter((day) => !isDayOff(day))
  for (const variant of input.variants) {
    const { period, stage } = variant
    const label = describeVariant(variant)
    const fail = (
      message: string
    ): { variantDays: TVariantDay[]; issue: string } => ({
      variantDays,
      issue: label
        ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`
        : message
    })
    if (period === null && stage === null) {
      return fail('Escolha o período ou a etapa dos horários próprios')
    }
    if (period !== null && period > input.periods.length) {
      return fail('O período não existe mais: escolha outro')
    }
    if (stage !== null && stage > input.rotationStages) {
      return fail('A etapa não existe no revezamento: escolha outra')
    }
    const key = `${period}:${stage}`
    if (keys.has(key))
      return fail('Já há um horário próprio para esse período e essa etapa')
    keys.add(key)
    const parsedDays: TVariantDay[] = []
    for (const workday of workdays) {
      const day = variant.days.find(
        ({ cycleDay }) => cycleDay === workday.cycleDay
      )
      if (!day) return fail('Informe os horários de todos os dias de trabalho')
      const parsed = parseDayTimes(toTimes(day))
      if ('message' in parsed) return fail(parsed.message)
      if (isDayOff(parsed.day)) {
        return fail(
          'As folgas são as da escala: informe os horários de todos os dias de trabalho'
        )
      }
      const normal = parseNormalMinutes(day.normal, parsed.day)
      if ('message' in normal) return fail(normal.message)
      parsedDays.push({
        period,
        stage,
        cycleDay: workday.cycleDay,
        ...parsed.day,
        ...normal
      })
    }
    for (const [index, day] of days.entries()) {
      const variantDay = parsedDays.find(
        ({ cycleDay }) => cycleDay === day.cycleDay
      )
      const nextBase = days[(index + 1) % days.length]
      const nextDay =
        parsedDays.find(({ cycleDay }) => cycleDay === nextBase.cycleDay) ??
        nextBase
      if (variantDay && findNightOverlap(variantDay, nextDay)) {
        return fail('A entrada deve ser depois da última saída do dia anterior')
      }
    }
    variantDays.push(...parsedDays)
  }
  return { variantDays, issue: null }
}

const refineCycle = (times: TVersionInput, context: z.RefinementCtx): void => {
  if (!versionShape.cycleLength.safeParse(times.cycleLength).success) return
  const { days, issues } = parseCycle(times)
  for (const issue of issues) context.addIssue({ code: 'custom', ...issue })
  const periodIssue = findPeriodIssue(times)
  if (periodIssue) {
    context.addIssue({
      code: 'custom',
      path: ['periods'],
      message: periodIssue
    })
  }
  if (issues.length > 0) return
  const { issue } = parseVariants(times, days)
  if (issue) {
    context.addIssue({ code: 'custom', path: ['variants'], message: issue })
  }
}

const toVersion = ({
  startDate,
  preAssignedBreak,
  ...times
}: TVersionInput & {
  startDate: string
  preAssignedBreak: boolean
}): {
  startDate: string
  cycleLength: number
  preAssignedBreak: boolean
  rotationStages: number
  days: TParsedCycleDay[]
  periods: TPeriod[]
  variantDays: TVariantDay[]
} => {
  const { days } = parseCycle(times)
  return {
    startDate,
    cycleLength: times.cycleLength,
    preAssignedBreak,
    rotationStages: times.rotationStages,
    days,
    periods: toPeriods(times.periods),
    variantDays: parseVariants(times, days).variantDays
  }
}

const nameSchema = z.string().trim().min(1, 'Informe o nome')

const endDateSchema = z
  .union([z.literal(''), z.iso.date({ error: 'Informe uma data válida' })])
  .optional()
  .transform((value) => (value === undefined || value === '' ? null : value))

// The end applies to every version, so the version saved with it must start by then; the model checks
// the others (#293)
const refineEndDate = (
  { startDate, endDate }: { startDate: string; endDate: string | null },
  context: z.RefinementCtx
): void => {
  if (endDate !== null && startDate > endDate) {
    context.addIssue({
      code: 'custom',
      path: ['startDate'],
      message: 'A versão deve começar até o fim da escala'
    })
  }
}

const kindSchema = z
  .enum(SHIFT_PATTERN_KINDS, { error: 'Selecione o tipo da escala' })
  .default('cycle')

const refineWeeks = (
  { kind, cycleLength }: { kind: string; cycleLength: number },
  context: z.RefinementCtx
): void => {
  if (!versionShape.cycleLength.safeParse(cycleLength).success) return
  if (kind === 'weekly' && cycleLength % DAYS_PER_WEEK !== 0) {
    context.addIssue({
      code: 'custom',
      path: ['cycleLength'],
      message: 'A escala semanal tem semanas inteiras'
    })
  }
}

const monthlyCompensationSchema = z.stringbool().default(false)

// CLT art. 59-A, parágrafo único: the 12x36 pay covers the holidays, but some decisions still apply the
// double of TST, Súmula 444 when the agreement doesn't say so, so the company may turn it off (#160)
const compensatedHolidaysSchema = z.stringbool().default(true)

// Empty follows the limit of the regime (#334)
const dailyLimitSchema = timeSchema
  .transform((value) => (value === '' ? null : timeToMinutes(value)))
  .refine((minutes) => minutes !== 0, {
    message: 'Informe uma duração maior que zero'
  })

type TCompensation = {
  monthlyCompensation: boolean
  compensatedHolidays: boolean
  dailyLimit: number | null
}

// A pattern compensated in the month has no daily limit (Decreto 13.173/2026, art. 3º)
const toCompensation = ({
  monthlyCompensation,
  compensatedHolidays,
  dailyLimit
}: TCompensation): TCompensation => ({
  monthlyCompensation,
  compensatedHolidays: monthlyCompensation && compensatedHolidays,
  dailyLimit: monthlyCompensation ? null : dailyLimit
})

export const createSchema = z
  .object({
    companyId: z.uuidv4(),
    name: nameSchema,
    kind: kindSchema,
    monthlyCompensation: monthlyCompensationSchema,
    compensatedHolidays: compensatedHolidaysSchema,
    dailyLimit: dailyLimitSchema,
    endDate: endDateSchema,
    ...versionShape
  })
  .superRefine(refineCycle)
  .superRefine(refineEndDate)
  .superRefine(refineWeeks)
  .transform(
    ({
      companyId,
      name,
      kind,
      monthlyCompensation,
      compensatedHolidays,
      dailyLimit,
      endDate,
      ...version
    }) => ({
      companyId,
      name,
      kind,
      ...toCompensation({
        monthlyCompensation,
        compensatedHolidays,
        dailyLimit
      }),
      endDate,
      version: toVersion(version)
    })
  )

export const updateSchema = z
  .object({
    id: z.uuidv4(),
    versionId: z.uuidv4().optional(),
    companyId: z.uuidv4(),
    name: nameSchema,
    kind: kindSchema,
    monthlyCompensation: monthlyCompensationSchema,
    compensatedHolidays: compensatedHolidaysSchema,
    dailyLimit: dailyLimitSchema,
    endDate: endDateSchema,
    ...versionShape
  })
  .superRefine(refineCycle)
  .superRefine(refineEndDate)
  .superRefine(refineWeeks)
  .transform(
    ({
      id,
      versionId,
      companyId,
      name,
      kind,
      monthlyCompensation,
      compensatedHolidays,
      dailyLimit,
      endDate,
      ...version
    }) => ({
      id,
      companyId,
      name,
      kind,
      ...toCompensation({
        monthlyCompensation,
        compensatedHolidays,
        dailyLimit
      }),
      endDate,
      version: { id: versionId, ...toVersion(version) }
    })
  )

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findManyByCompanyIdSchema = z.uuidv4()
