'use client'

import { Copy, Eraser, Plus, Trash2 } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Disclosure } from '@/app/components/ui/custom/disclosure'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { useResetKey } from '@/app/hooks/use-reset-key'
import { showActionError } from '@/app/utils/action-error'
import { highlightRecord } from '@/app/utils/highlight-record'
import { formatPairs } from '@/app/utils/shift-pair'
import { getWeekdayLabel, WEEKDAY_SHORT_LABELS } from '@/app/utils/weekday'
import { TIME_FIELDS, type TTimeField } from '@/constants/time'
import { minutesToTime } from '@/infra/time'
import { toPairs } from '@/models/shift-assignment/utils'
import {
  CYCLE_DAYS,
  DAYS_PER_WEEK,
  getDayNormalFieldName,
  getDayTimeFieldName,
  getWeekLabel,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MAX_WEEKS,
  MIN_CYCLE_LENGTH,
  SHIFT_PATTERN_TEMPLATES,
  type TShiftPatternKind
} from '@/models/shift-pattern/utils'

import { formatCycleDays, getShiftPatternElementId } from '../utils'
import { save } from './actions'
import { MonthVariantFields, type TBaseGroup } from './month-variant-fields'
import { NormalInput, TimeInputs } from './time-inputs'
import type {
  TShiftPatternFormState,
  TShiftPatternFormValues,
  TShiftPatternSheetMode
} from './types'
import {
  addWeek,
  countCycleDays,
  countWeeks,
  EMPTY_TIMES,
  getDayNormals,
  getDayTimesList,
  getNormalLoad,
  getTimesMinutes,
  isEmptyTimes,
  removeLastWeek,
  toDayNormals,
  toDayTimesList,
  toggleTimeRowDay,
  toTimeRows,
  toTimes,
  type TTimeRow,
  type TTimes
} from './utils'

const KIND_OPTIONS = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'cycle', label: 'Ciclo em dias' }
]

const START_DATE_DESCRIPTIONS: Record<
  TShiftPatternSheetMode,
  Record<TShiftPatternKind, string>
> = {
  create: {
    weekly: 'O dia em que os horários começam a valer.',
    cycle: 'O primeiro dia do ciclo.'
  },
  duplicate: {
    weekly: 'O dia em que os horários começam a valer.',
    cycle: 'O primeiro dia do ciclo.'
  },
  'new-version': {
    weekly:
      'O dia em que os horários desta versão começam a valer. A anterior continua valendo nos dias antes dela.',
    cycle:
      'O primeiro dia do ciclo desta versão. A anterior continua valendo nos dias antes dela.'
  },
  'edit-version': {
    weekly: 'O dia em que os horários desta versão começam a valer.',
    cycle: 'O primeiro dia do ciclo desta versão.'
  }
}

type TTemplate = (typeof SHIFT_PATTERN_TEMPLATES)[number]

const getTemplateSummary = ({ days }: TTemplate): string => {
  const workdays = days.filter((day) => !isDayOff(day))
  const offDays = days.length - workdays.length
  return `${workdays.length} de trabalho e ${offDays} de folga, das ${formatPairs(toPairs(workdays[0]))}. Mude os horários abaixo, se precisar.`
}

const formatLoad = (minutes: number | null): string =>
  minutes === null ? '—' : minutesToTime(minutes)

// The time past the normal load is planned overtime, shown beside the load (#300)
const formatDayLoad = (times: TTimes, normal: string): string => {
  const minutes = getTimesMinutes(times)
  const normalLoad = getNormalLoad(times, normal)
  return minutes === null || normalLoad === null || normalLoad === minutes
    ? formatLoad(minutes)
    : `${minutesToTime(normalLoad)} + ${minutesToTime(minutes - normalLoad)} de hora extra prevista`
}

const sumLoads = (loads: (number | null)[]): number =>
  loads
    .filter((minutes) => minutes !== null)
    .reduce((total, minutes) => total + minutes, 0)

export const ShiftPatternForm = ({
  mode,
  defaultValues,
  onSaved
}: {
  mode: TShiftPatternSheetMode
  defaultValues: TShiftPatternFormValues
  onSaved: () => void
}) => {
  const [values, setValues] = useState(defaultValues)
  // Read once, or unchecking the only option would close the section in use
  const [opensWithOptions] = useState(
    () =>
      defaultValues.monthlyCompensation === 'true' ||
      defaultValues.preAssignedBreak === 'true' ||
      !!defaultValues.dailyLimit
  )
  // React resets the form after the action, which unchecks the input of a checkbox while it still shows checked
  const [monthlyCompensation, setMonthlyCompensation] = useState(
    defaultValues.monthlyCompensation === 'true'
  )
  const [compensatedHolidays, setCompensatedHolidays] = useState(
    defaultValues.compensatedHolidays !== 'false'
  )
  const [preAssignedBreak, setPreAssignedBreak] = useState(
    defaultValues.preAssignedBreak === 'true'
  )
  const [kind, setKind] = useState<TShiftPatternKind>(
    defaultValues.kind === 'cycle' ? 'cycle' : 'weekly'
  )
  const [cycleLength, setCycleLength] = useState(
    defaultValues.cycleLength ?? ''
  )
  const [dayTimesList, setDayTimesList] = useState(() =>
    getDayTimesList(defaultValues)
  )
  const [dayNormals, setDayNormals] = useState(() =>
    getDayNormals(defaultValues)
  )
  const [weeks, setWeeks] = useState(() =>
    countWeeks(Number(defaultValues.cycleLength ?? DAYS_PER_WEEK))
  )
  const [timeRows, setTimeRows] = useState<TTimeRow[]>(() => {
    const initial = toTimeRows(
      getDayTimesList(defaultValues),
      countWeeks(Number(defaultValues.cycleLength ?? DAYS_PER_WEEK)),
      getDayNormals(defaultValues)
    )
    return initial.length > 0
      ? initial
      : [{ key: 0, times: EMPTY_TIMES, normal: '', cycleDays: [] }]
  })
  const [nextKey, setNextKey] = useState(timeRows.length)
  const [template, setTemplate] = useState<TTemplate | null>(null)
  // The select of the template mounts again when another type drops the template
  const [templateKey, setTemplateKey] = useState(0)
  const initialState: TShiftPatternFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TShiftPatternFormState,
      formData: FormData
    ): Promise<TShiftPatternFormState> => {
      const result = await save(previousState, formData)
      const { values } = result
      if (result.success && result.savedId)
        highlightRecord(getShiftPatternElementId(result.savedId))
      if (values) setValues((previous) => ({ ...previous, ...values }))
      return result
    },
    initialState
  )
  const resetKey = useResetKey(state)
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const weekly = kind === 'weekly'
  const weeklyDayTimesList = toDayTimesList(timeRows)
  const weeklyDayNormals = toDayNormals(timeRows)
  const weeklyLength = weeks * DAYS_PER_WEEK
  const cycleDayCount = countCycleDays(cycleLength)
  const errors = state.errors ?? {}
  const getDayError = (
    cycleDay: number,
    field: TTimeField
  ): string | undefined => errors[getDayTimeFieldName(cycleDay, field)]

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Escala salva com sucesso!')
      onSaved()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onSaved])

  // A button that removes its own row (or that the last week hides) would leave the focus on the page
  const [focusTarget, setFocusTarget] = useState<{
    id: string
    count: number
  } | null>(null)
  useEffect(() => {
    if (focusTarget)
      formReference.current
        ?.querySelector<HTMLElement>(`[id="${CSS.escape(focusTarget.id)}"]`)
        ?.focus()
  }, [focusTarget])
  const moveFocus = (target: string): void =>
    setFocusTarget((current) => ({
      id: `${id}-${target}`,
      count: (current?.count ?? 0) + 1
    }))

  // The rows are keyed by a counter, so a row that replaces another never takes its inputs
  const replaceTimeRows = (list: TTimeRow[]): void => {
    setTimeRows(
      list.map((timeRow, index) => ({ ...timeRow, key: nextKey + index }))
    )
    setNextKey(nextKey + list.length)
  }

  const changeKind = (value: string | null): void => {
    if (value !== 'weekly' && value !== 'cycle') return
    if (value === kind) return
    setTemplate(null)
    setTemplateKey((key) => key + 1)
    if (value === 'cycle') {
      setDayTimesList(weeklyDayTimesList)
      setDayNormals(weeklyDayNormals)
      setCycleLength(String(weeklyLength))
    } else {
      const count = countWeeks(cycleDayCount)
      setWeeks(count)
      replaceTimeRows(
        toTimeRows(dayTimesList.slice(0, cycleDayCount), count, dayNormals)
      )
    }
    setKind(value)
  }

  // The template says the type too, which people look for in it, not in a field of its own (#361)
  const applyTemplate = (key: string | null): void => {
    const next = SHIFT_PATTERN_TEMPLATES.find((item) => item.key === key)
    if (!next) return
    const list = CYCLE_DAYS.map((cycleDay) =>
      cycleDay <= next.days.length
        ? toTimes(next.days[cycleDay - 1])
        : EMPTY_TIMES
    )
    if (next.days.length === DAYS_PER_WEEK) {
      setKind('weekly')
      setWeeks(1)
      replaceTimeRows(toTimeRows(list, 1))
    } else {
      setKind('cycle')
      setDayTimesList(list)
      setDayNormals(CYCLE_DAYS.map(() => ''))
      setCycleLength(String(next.days.length))
    }
    setTemplate(next)
  }

  const updateTimeRow = (
    key: number,
    change: (timeRow: TTimeRow) => TTimeRow
  ): void =>
    setTimeRows((current) =>
      current.map((timeRow) =>
        timeRow.key === key ? change(timeRow) : timeRow
      )
    )

  const updateDay = (cycleDay: number, times: TTimes): void =>
    setDayTimesList((current) =>
      current.map((item, index) => (index === cycleDay - 1 ? times : item))
    )

  // The loads are the normal ones, so the planned overtime doesn't count in them (#300)
  const weekLoads = Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: DAYS_PER_WEEK }, (_, weekday) => {
      const index = week * DAYS_PER_WEEK + weekday
      const times = weeklyDayTimesList[index]
      return isEmptyTimes(times)
        ? 0
        : getNormalLoad(times, weeklyDayNormals[index])
    })
  )
  const cycleLoads = dayTimesList
    .slice(0, cycleDayCount)
    .map((times, index) =>
      isEmptyTimes(times) ? 0 : getNormalLoad(times, dayNormals[index])
    )
  const hasPlannedOvertime = (weekly ? weeklyDayTimesList : dayTimesList).some(
    (times, index) =>
      !isEmptyTimes(times) &&
      getNormalLoad(times, (weekly ? weeklyDayNormals : dayNormals)[index]) !==
        getTimesMinutes(times)
  )
  const baseGroups: TBaseGroup[] = weekly
    ? timeRows
        .filter(
          ({ times, cycleDays }) => !isEmptyTimes(times) && cycleDays.length > 0
        )
        .map((timeRow) => ({
          key: String(timeRow.key),
          label: `Horário ${timeRows.indexOf(timeRow) + 1}, ${formatCycleDays(timeRow.cycleDays, { weekly, weeks })}`,
          cycleDays: timeRow.cycleDays.filter(
            (cycleDay) => cycleDay <= weeklyLength
          ),
          times: timeRow.times,
          normal: timeRow.normal
        }))
    : dayTimesList
        .slice(0, cycleDayCount)
        .map((times, index) => ({
          key: String(index + 1),
          label: `Dia ${index + 1}`,
          cycleDays: [index + 1],
          times,
          normal: dayNormals[index]
        }))
        .filter(({ times }) => !isEmptyTimes(times))
  const cycleTotal = sumLoads(cycleLoads)
  // A day error out of every timeRow, such as a pattern with no workday, shows below them
  const assignedDays = new Set(timeRows.flatMap(({ cycleDays }) => cycleDays))
  const unassignedDayError = CYCLE_DAYS.filter(
    (cycleDay) => !assignedDays.has(cycleDay)
  )
    .flatMap((cycleDay) =>
      TIME_FIELDS.map((field) => getDayError(cycleDay, field))
    )
    .find(Boolean)

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        {values.versionId && (
          <input type="hidden" name="versionId" value={values.versionId} />
        )}
        <FormField
          id={`${id}-name`}
          name="name"
          label="Nome"
          defaultValue={values.name}
          error={errors.name}
        />
        {/* A template replaces every time, which would lose the ones copied from the pattern (#325) */}
        {mode === 'create' && (
          <Select
            resetKey={String(templateKey)}
            id={`${id}-template`}
            label="Modelo"
            placeholder="Escolha um modelo ou preencha os horários"
            description={template ? getTemplateSummary(template) : undefined}
            defaultValue={template?.key}
            options={SHIFT_PATTERN_TEMPLATES.map(({ key, label }) => ({
              value: key,
              label
            }))}
            onValueChange={applyTemplate}
          />
        )}
        <Select
          id={`${id}-kind`}
          name="kind"
          label="Tipo"
          placeholder="Selecione o tipo"
          description="A semanal segue os dias da semana. O ciclo em dias é para escalas como a 12x36."
          options={KIND_OPTIONS}
          defaultValue={kind}
          onValueChange={changeKind}
          error={errors.kind}
        />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <FormField
            id={`${id}-start-date`}
            name="startDate"
            type="date"
            label="Início"
            description={START_DATE_DESCRIPTIONS[mode][kind]}
            defaultValue={values.startDate}
            error={errors.startDate}
          />
          <FormField
            id={`${id}-end-date`}
            name="endDate"
            type="date"
            label="Fim (opcional)"
            description="Depois dessa data, ninguém segue a escala."
            defaultValue={values.endDate}
            error={errors.endDate}
          />
        </div>
        {!weekly && (
          <FormField
            id={`${id}-cycle-length`}
            name="cycleLength"
            type="number"
            inputMode="numeric"
            min={MIN_CYCLE_LENGTH}
            max={MAX_CYCLE_LENGTH}
            label="Dias do ciclo"
            description={`De ${MIN_CYCLE_LENGTH} a ${MAX_CYCLE_LENGTH} dias. Depois do último, o ciclo recomeça.`}
            value={cycleLength}
            onChange={(event) => setCycleLength(event.target.value)}
            error={errors.cycleLength}
          />
        )}
        {weekly ? (
          <>
            <input type="hidden" name="cycleLength" value={weeklyLength} />
            {weeklyDayTimesList
              .slice(0, weeklyLength)
              .flatMap((times, index) => [
                ...TIME_FIELDS.map((field) => (
                  <input
                    key={`${index}-${field}`}
                    type="hidden"
                    name={getDayTimeFieldName(index + 1, field)}
                    value={times[field]}
                  />
                )),
                <input
                  key={`${index}-normal`}
                  type="hidden"
                  name={getDayNormalFieldName(index + 1)}
                  value={weeklyDayNormals[index]}
                />
              ])}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                {weeks === 1
                  ? '1 semana'
                  : `${weeks} semanas, de A a ${getWeekLabel(weeks)}`}
              </p>
              <div className="flex flex-wrap gap-1">
                {weeks > 1 && (
                  <Button
                    id={`${id}-remove-week`}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTimeRows((current) => removeLastWeek(current, weeks))
                      setWeeks(weeks - 1)
                      if (weeks === 2) moveFocus('add-week')
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    {`Remover a semana ${getWeekLabel(weeks)}`}
                  </Button>
                )}
                {weeks < MAX_WEEKS && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    id={`${id}-add-week`}
                    aria-describedby={`${id}-add-week-description`}
                    onClick={() => {
                      setTimeRows((current) => addWeek(current, weeks))
                      setWeeks(weeks + 1)
                      if (weeks + 1 === MAX_WEEKS) moveFocus('remove-week')
                    }}
                  >
                    <Plus aria-hidden="true" />
                    Adicionar semana
                  </Button>
                )}
              </div>
            </div>
            <p
              id={`${id}-add-week-description`}
              className="-mt-2 text-sm text-muted-foreground"
            >
              Para o que muda de uma semana para outra, como um sábado que
              reveza.
            </p>
            {errors.cycleLength && (
              <p
                role="alert"
                tabIndex={-1}
                data-form-error
                className="text-sm text-destructive"
              >
                {errors.cycleLength}
              </p>
            )}
            {timeRows.map((timeRow, index) => {
              const label = `Horário ${index + 1}`
              const labelId = `${id}-timeRow-${timeRow.key}-label`
              const errorId = `${id}-timeRow-${timeRow.key}-error`
              const fieldErrors = TIME_FIELDS.map((field) =>
                timeRow.cycleDays
                  .map((cycleDay) => getDayError(cycleDay, field))
                  .find(Boolean)
              )
              const normalError = timeRow.cycleDays
                .map((cycleDay) => errors[getDayNormalFieldName(cycleDay)])
                .find(Boolean)
              const error = fieldErrors.find(Boolean) ?? normalError
              const warningId = `${id}-timeRow-${timeRow.key}-warning`
              const withoutDays =
                !isEmptyTimes(timeRow.times) && timeRow.cycleDays.length === 0
              const describedBy = [error && errorId, withoutDays && warningId]
                .filter(Boolean)
                .join(' ')

              return (
                <div
                  key={timeRow.key}
                  role="group"
                  aria-labelledby={labelId}
                  aria-describedby={describedBy || undefined}
                  className="flex flex-col gap-3 rounded-lg border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span id={labelId} className="text-sm font-medium">
                      {label}
                      <span className="font-normal text-muted-foreground">
                        {` · ${isEmptyTimes(timeRow.times) ? '—' : formatDayLoad(timeRow.times, timeRow.normal)} por dia`}
                      </span>
                    </span>
                    <IconButton
                      tooltip="Remover"
                      type="button"
                      variant="ghost"
                      aria-label={`Remover o ${label.toLowerCase()}`}
                      onClick={() => {
                        setTimeRows((current) =>
                          current.filter(({ key }) => key !== timeRow.key)
                        )
                        moveFocus('add-timeRow')
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </div>
                  <TimeInputs
                    label={label}
                    times={timeRow.times}
                    errors={fieldErrors}
                    errorId={errorId}
                    onChange={(field, value) =>
                      updateTimeRow(timeRow.key, (current) => ({
                        ...current,
                        times: { ...current.times, [field]: value }
                      }))
                    }
                  />
                  <NormalInput
                    id={`${id}-timeRow-${timeRow.key}-normal`}
                    label={label}
                    value={timeRow.normal}
                    // The message shown is the times' one while they have an error, so the load only reads its own
                    error={error === normalError ? normalError : undefined}
                    errorId={errorId}
                    onChange={(value) =>
                      updateTimeRow(timeRow.key, (current) => ({
                        ...current,
                        normal: value
                      }))
                    }
                  />
                  {Array.from({ length: weeks }, (_, week) => (
                    <fieldset key={week} className="flex flex-col gap-2">
                      <legend className="mb-2 text-xs text-muted-foreground">
                        {weeks === 1
                          ? `Dias do ${label.toLowerCase()}`
                          : `Semana ${getWeekLabel(week + 1)}`}
                      </legend>
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {WEEKDAY_SHORT_LABELS.map((weekdayLabel, weekday) => {
                          const cycleDay = week * DAYS_PER_WEEK + weekday + 1
                          return (
                            <Label key={weekday} className="font-normal">
                              <Checkbox
                                key={resetKey}
                                aria-label={getWeekdayLabel(
                                  (weekday + 1) % DAYS_PER_WEEK
                                )}
                                checked={timeRow.cycleDays.includes(cycleDay)}
                                onCheckedChange={(checked) =>
                                  setTimeRows((current) =>
                                    toggleTimeRowDay(
                                      current,
                                      timeRow.key,
                                      cycleDay,
                                      checked
                                    )
                                  )
                                }
                              />
                              {weekdayLabel}
                            </Label>
                          )
                        })}
                      </div>
                    </fieldset>
                  ))}
                  {withoutDays && (
                    <p
                      id={warningId}
                      className="text-sm text-amber-700 dark:text-amber-400"
                    >
                      Marque os dias deste horário, ou ele não é salvo.
                    </p>
                  )}
                  {error && (
                    <p id={errorId} className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </div>
              )
            })}
            <Button
              id={`${id}-add-timeRow`}
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => {
                setTimeRows((current) => [
                  ...current,
                  {
                    key: nextKey,
                    times: EMPTY_TIMES,
                    normal: '',
                    cycleDays: []
                  }
                ])
                setNextKey((key) => key + 1)
              }}
            >
              <Plus aria-hidden="true" />
              Adicionar horário
            </Button>
            {unassignedDayError && (
              <p
                role="alert"
                tabIndex={-1}
                data-form-error
                className="text-sm text-destructive"
              >
                {unassignedDayError}
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Marque os dias de cada horário. Os dias sem horário são folga. Um
              horário antes do anterior é do dia seguinte, como a saída às 07:00
              depois da entrada às 19:00.
            </p>
            <Table aria-label="Carga de cada dia">
              <TableHeader>
                <TableRow>
                  <TableHead>Semana</TableHead>
                  {WEEKDAY_SHORT_LABELS.map((weekdayLabel) => (
                    <TableHead key={weekdayLabel}>{weekdayLabel}</TableHead>
                  ))}
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {weekLoads.map((loads, week) => (
                  <TableRow key={week}>
                    <TableHead scope="row">{getWeekLabel(week + 1)}</TableHead>
                    {loads.map((minutes, weekday) => (
                      <TableCell
                        key={weekday}
                        className="font-mono tabular-nums"
                      >
                        {minutes === 0 ? (
                          <span className="text-muted-foreground">Folga</span>
                        ) : (
                          formatLoad(minutes)
                        )}
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-mono tabular-nums">
                      {minutesToTime(sumLoads(loads))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {hasPlannedOvertime && (
              <p className="text-sm text-muted-foreground">
                Os totais são da carga normal, sem a hora extra prevista.
              </p>
            )}
          </>
        ) : (
          <>
            {/* Every day stays mounted, so changing the cycle length doesn't lose the times typed in the hidden ones */}
            <div className="flex flex-col gap-4">
              {CYCLE_DAYS.map((cycleDay) => {
                const isOutOfCycle = cycleDay > cycleDayCount
                const times = dayTimesList[cycleDay - 1]
                const fieldErrors = TIME_FIELDS.map((field) =>
                  getDayError(cycleDay, field)
                )
                const normalField = getDayNormalFieldName(cycleDay)
                const normal = dayNormals[cycleDay - 1]
                const error = fieldErrors.find(Boolean) ?? errors[normalField]
                const dayLabel = `Dia ${cycleDay}`
                const labelId = `${id}-day-${cycleDay}-label`
                const errorId = `${id}-day-${cycleDay}-error`
                const minutes = cycleLoads[cycleDay - 1] ?? null

                return (
                  <fieldset
                    key={cycleDay}
                    aria-labelledby={labelId}
                    aria-describedby={error ? errorId : undefined}
                    hidden={isOutOfCycle}
                    disabled={isOutOfCycle}
                    className="flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span id={labelId} className="text-sm font-medium">
                        {dayLabel}
                        <span className="font-normal text-muted-foreground">
                          {minutes === 0
                            ? ' · Folga'
                            : ` · ${formatDayLoad(times, normal)}`}
                        </span>
                      </span>
                      <div className="flex gap-1">
                        <IconButton
                          tooltip="Copiar para os outros dias"
                          type="button"
                          variant="ghost"
                          aria-label={`Copiar para os outros dias o horário do ${dayLabel.toLowerCase()}`}
                          disabled={isEmptyTimes(times)}
                          focusableWhenDisabled
                          onClick={() =>
                            setDayTimesList((current) =>
                              current.map((item, index) =>
                                index < cycleDayCount ? times : item
                              )
                            )
                          }
                        >
                          <Copy aria-hidden="true" />
                        </IconButton>
                        <IconButton
                          tooltip="Marcar como folga"
                          type="button"
                          variant="ghost"
                          aria-label={`Marcar como folga o ${dayLabel.toLowerCase()}`}
                          disabled={isEmptyTimes(times)}
                          focusableWhenDisabled
                          onClick={() => updateDay(cycleDay, EMPTY_TIMES)}
                        >
                          <Eraser aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                    <TimeInputs
                      label={dayLabel}
                      times={times}
                      names={TIME_FIELDS.map((field) =>
                        getDayTimeFieldName(cycleDay, field)
                      )}
                      errors={fieldErrors}
                      errorId={errorId}
                      onChange={(field, value) =>
                        updateDay(cycleDay, { ...times, [field]: value })
                      }
                    />
                    {!isEmptyTimes(times) && (
                      <NormalInput
                        id={`${id}-day-${cycleDay}-normal`}
                        name={normalField}
                        label={dayLabel}
                        value={normal}
                        error={
                          error === errors[normalField] ? error : undefined
                        }
                        errorId={errorId}
                        onChange={(value) =>
                          setDayNormals((current) =>
                            current.map((item, index) =>
                              index === cycleDay - 1 ? value : item
                            )
                          )
                        }
                      />
                    )}
                    {error && (
                      <p id={errorId} className="text-sm text-destructive">
                        {error}
                      </p>
                    )}
                  </fieldset>
                )
              })}
            </div>
            <p className="text-sm text-muted-foreground">
              {`Carga do ciclo: ${minutesToTime(cycleTotal)}`}
              {cycleDayCount > 0 &&
                ` · média de ${minutesToTime(Math.round((cycleTotal * DAYS_PER_WEEK) / cycleDayCount))} por semana`}
              {hasPlannedOvertime &&
                ', na carga normal, sem a hora extra prevista'}
            </p>
            <p className="text-sm text-muted-foreground">
              Deixe o dia em branco para marcar folga. Um horário antes do
              anterior é do dia seguinte, como a saída às 07:00 depois da
              entrada às 19:00.
            </p>
          </>
        )}
        {/* After the times, since few patterns need them (#361) */}
        <Disclosure
          title="Mais opções"
          summary={[
            monthlyCompensation && 'Compensada no mês',
            preAssignedBreak && 'Intervalo pré-assinalado',
            !monthlyCompensation && values.dailyLimit && 'Limite diário próprio'
          ]
            .filter(Boolean)
            .join(', ')}
          open={opensWithOptions || !!errors.dailyLimit}
        >
          <div className="grid gap-3">
            <input
              type="hidden"
              name="monthlyCompensation"
              value={String(monthlyCompensation)}
            />
            <Label className="font-normal">
              <Checkbox
                key={resetKey}
                checked={monthlyCompensation}
                onCheckedChange={setMonthlyCompensation}
                aria-describedby={`${id}-monthly-compensation-description`}
              />
              Compensada no mês (12x36)
            </Label>
            <p
              id={`${id}-monthly-compensation-description`}
              className="-mt-1 text-sm text-muted-foreground"
            >
              O limite semanal é conferido pela média do mês, e o diário do
              regime não se aplica.
            </p>
          </div>
          {monthlyCompensation && (
            <div className="grid gap-3">
              <input
                type="hidden"
                name="compensatedHolidays"
                value={String(compensatedHolidays)}
              />
              <Label className="font-normal">
                <Checkbox
                  key={resetKey}
                  checked={compensatedHolidays}
                  onCheckedChange={setCompensatedHolidays}
                  aria-describedby={`${id}-compensated-holidays-description`}
                />
                Feriados compensados pela remuneração
              </Label>
              <p
                id={`${id}-compensated-holidays-description`}
                className="-mt-1 text-sm text-muted-foreground"
              >
                O feriado é um dia normal da escala, sem hora extra de feriado
                (CLT, art. 59-A, parágrafo único). Desmarque se o acordo não
                prevê essa compensação: o feriado trabalhado segue então o
                tratamento de feriado do regime de jornada.
              </p>
            </div>
          )}
          {!monthlyCompensation && (
            <FormField
              id={`${id}-daily-limit`}
              name="dailyLimit"
              type="time"
              label="Limite diário desta escala"
              description="Só para escalas que passam do limite em alguns dias e compensam na mesma semana."
              defaultValue={values.dailyLimit}
              error={errors.dailyLimit}
            />
          )}
          <div className="grid gap-3">
            <input
              type="hidden"
              name="preAssignedBreak"
              value={String(preAssignedBreak)}
            />
            <Label className="font-normal">
              <Checkbox
                key={resetKey}
                checked={preAssignedBreak}
                onCheckedChange={setPreAssignedBreak}
                aria-describedby={`${id}-pre-assigned-break-description`}
              />
              Intervalo pré-assinalado
            </Label>
            <p
              id={`${id}-pre-assigned-break-description`}
              className="-mt-1 text-sm text-muted-foreground"
            >
              O funcionário bate só a entrada e a saída, e o intervalo da escala
              é descontado (CLT, art. 74, § 2º).
            </p>
          </div>
        </Disclosure>
        <MonthVariantFields
          id={id}
          defaultValues={values}
          baseGroups={baseGroups}
          errors={{
            periods: errors.periods,
            variants: errors.variants,
            rotationStages: errors.rotationStages
          }}
        />
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
