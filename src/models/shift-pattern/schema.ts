import { z } from 'zod'

import { TIME_FIELDS, TIME_PAIRS, type TTimeField } from '@/constants/time'
import { timeSchema, timeToMinutes } from '@/infra/time'

import {
  CYCLE_DAYS,
  DAYS_PER_WEEK,
  getDayTimeFieldName,
  getDayTimes,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MIN_CYCLE_LENGTH,
  MINUTES_PER_DAY,
  SHIFT_PATTERN_KINDS,
  type TCycleDay,
  type TCycleDayTimes,
  type TShiftPatternTimeFieldName
} from './utils'

const timeFieldsShape = Object.fromEntries(
  CYCLE_DAYS.flatMap((cycleDay) =>
    TIME_PAIRS.flatMap(({ entry, exit }) => [
      [getDayTimeFieldName(cycleDay, entry), timeSchema],
      [getDayTimeFieldName(cycleDay, exit), timeSchema]
    ])
  )
) as Record<TShiftPatternTimeFieldName, typeof timeSchema>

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
  ...timeFieldsShape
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

const parseCycle = (
  times: TCycleTimes
): { days: TCycleDay[]; issues: TCycleIssue[] } => {
  const days: TCycleDay[] = []
  const issues: TCycleIssue[] = []
  for (const cycleDay of CYCLE_DAYS.slice(0, times.cycleLength)) {
    const parsed = parseDay(times, cycleDay)
    if ('issue' in parsed) issues.push(parsed.issue)
    else days.push(parsed.day)
  }
  if (issues.length > 0) return { days, issues }

  if (days.every(isDayOff)) {
    issues.push({
      path: [getDayTimeFieldName(1, 'entry1')],
      message: 'Informe os horários de pelo menos um dia de trabalho'
    })
  }

  for (const [index, day] of days.entries()) {
    const lastTime = getDayTimes(day).at(-1)
    if (lastTime === undefined || lastTime <= MINUTES_PER_DAY) continue
    const nextDay = days[(index + 1) % days.length]
    if (
      nextDay.entry1 !== null &&
      nextDay.entry1 + MINUTES_PER_DAY < lastTime
    ) {
      issues.push({
        path: [getDayTimeFieldName(nextDay.cycleDay, 'entry1')],
        message: 'A entrada deve ser depois da última saída do dia anterior'
      })
    }
  }

  return { days, issues }
}

const refineCycle = (times: TCycleTimes, context: z.RefinementCtx): void => {
  if (!versionShape.cycleLength.safeParse(times.cycleLength).success) return
  for (const issue of parseCycle(times).issues)
    context.addIssue({ code: 'custom', ...issue })
}

const toVersion = ({
  startDate,
  preAssignedBreak,
  ...times
}: TCycleTimes & {
  startDate: string
  preAssignedBreak: boolean
}): {
  startDate: string
  cycleLength: number
  preAssignedBreak: boolean
  days: TCycleDay[]
} => ({
  startDate,
  cycleLength: times.cycleLength,
  preAssignedBreak,
  days: parseCycle(times).days
})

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

const toCompensationFlags = ({
  monthlyCompensation,
  compensatedHolidays
}: {
  monthlyCompensation: boolean
  compensatedHolidays: boolean
}): { monthlyCompensation: boolean; compensatedHolidays: boolean } => ({
  monthlyCompensation,
  compensatedHolidays: monthlyCompensation && compensatedHolidays
})

export const createSchema = z
  .object({
    companyId: z.uuidv4(),
    name: nameSchema,
    kind: kindSchema,
    monthlyCompensation: monthlyCompensationSchema,
    compensatedHolidays: compensatedHolidaysSchema,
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
      endDate,
      ...version
    }) => ({
      companyId,
      name,
      kind,
      ...toCompensationFlags({ monthlyCompensation, compensatedHolidays }),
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
      endDate,
      ...version
    }) => ({
      id,
      companyId,
      name,
      kind,
      ...toCompensationFlags({ monthlyCompensation, compensatedHolidays }),
      endDate,
      version: { id: versionId, ...toVersion(version) }
    })
  )

export const removeSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const findManyByCompanyIdSchema = z.uuidv4()
