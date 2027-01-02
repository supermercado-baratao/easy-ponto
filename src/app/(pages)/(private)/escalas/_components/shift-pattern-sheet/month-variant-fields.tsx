'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  DAYS_PER_MONTH,
  getStageLabel,
  MAX_ROTATION_STAGES,
  MIN_ROTATION_STAGES
} from '@/models/shift-pattern/utils'

import { NormalInput, TimeInputs } from './time-inputs'
import type { TShiftPatternFormValues } from './types'
import {
  parsePeriodDrafts,
  parseVariantDrafts,
  toPeriodsValue,
  toVariantsValue,
  type TPeriodDraft,
  type TPeriodMonthDraft,
  type TTimes,
  type TVariantDraft
} from './utils'

export type TBaseGroup = {
  key: string
  label: string
  cycleDays: number[]
  times: TTimes
  normal: string
}

const ALL = 'all'

const STAGE_OPTIONS = [
  { value: '0', label: 'Sem revezamento mensal' },
  ...Array.from(
    { length: MAX_ROTATION_STAGES - MIN_ROTATION_STAGES + 1 },
    (_, index) => {
      const count = index + MIN_ROTATION_STAGES
      return {
        value: String(count),
        label: `${count} etapas, de A a ${getStageLabel(count)}`
      }
    }
  )
]

const formatPeriodDays = ({ startDay, endDay }: TPeriodDraft): string =>
  startDay && endDay ? `dia ${startDay} ao ${endDay}` : 'dias a preencher'

const ErrorMessage = ({ id, error }: { id: string; error?: string }) =>
  error ? (
    <p
      id={id}
      role="alert"
      tabIndex={-1}
      data-form-error
      className="text-sm text-destructive"
    >
      {error}
    </p>
  ) : null

const PeriodMonthRow = ({
  id,
  label,
  month,
  onChange,
  onRemove
}: {
  id: string
  label: string
  month: TPeriodMonthDraft
  onChange: (month: TPeriodMonthDraft) => void
  onRemove: () => void
}) => (
  <div
    role="group"
    aria-label={label}
    className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"
  >
    {(
      [
        ['month', 'Mês', 'month'],
        ['startDate', 'Início', 'date'],
        ['endDate', 'Fim', 'date']
      ] as const
    ).map(([field, fieldLabel, type]) => (
      <div key={field} className="flex flex-col gap-1">
        <label
          htmlFor={`${id}-${field}`}
          className="text-xs text-muted-foreground"
        >
          {fieldLabel}
        </label>
        <FieldInput
          id={`${id}-${field}`}
          type={type}
          value={month[field]}
          onChange={(event) =>
            onChange({ ...month, [field]: event.target.value })
          }
        />
      </div>
    ))}
    <IconButton
      tooltip="Remover"
      type="button"
      variant="ghost"
      aria-label={`Remover ${label.toLowerCase()}`}
      onClick={onRemove}
    >
      <Trash2 aria-hidden="true" />
    </IconButton>
  </div>
)

// The removed block takes the focused button with it, so the focus goes to the button that adds another one
const focusById = (elementId: string): void =>
  document
    .querySelector<HTMLElement>(`[id="${CSS.escape(elementId)}"]`)
    ?.focus()

export const MonthVariantFields = ({
  id,
  defaultValues,
  baseGroups,
  errors
}: {
  id: string
  defaultValues: TShiftPatternFormValues
  baseGroups: TBaseGroup[]
  errors: Partial<Record<'periods' | 'variants' | 'rotationStages', string>>
}) => {
  const [periods, setPeriods] = useState(() =>
    parsePeriodDrafts(defaultValues.periods)
  )
  const [variants, setVariants] = useState(() =>
    parseVariantDrafts(defaultValues.variants, periods)
  )
  const [rotationStages, setRotationStages] = useState(
    Number(defaultValues.rotationStages ?? 0)
  )
  const [nextKey, setNextKey] = useState(
    Math.max(periods.length, variants.length) + 1
  )
  const takeKey = (): number => {
    setNextKey((key) => key + 1)
    return nextKey
  }

  const workdays = baseGroups.flatMap(({ cycleDays, times, normal }) =>
    cycleDays.map((cycleDay) => ({ cycleDay, times, normal }))
  )

  const updatePeriod = (
    key: number,
    change: (period: TPeriodDraft) => TPeriodDraft
  ): void =>
    setPeriods((current) =>
      current.map((period) => (period.key === key ? change(period) : period))
    )

  const removePeriod = (key: number): void => {
    setPeriods((current) => current.filter((period) => period.key !== key))
    setVariants((current) =>
      current.filter(({ periodKey }) => periodKey !== key)
    )
  }

  const updateVariant = (
    key: number,
    change: (variant: TVariantDraft) => TVariantDraft
  ): void =>
    setVariants((current) =>
      current.map((variant) =>
        variant.key === key ? change(variant) : variant
      )
    )

  const changeStages = (value: string | null): void => {
    const count = value === null ? 0 : Number(value)
    setRotationStages(count)
    setVariants((current) =>
      current.filter(({ stage }) => stage === null || stage <= count)
    )
  }

  const periodOptions = [
    { value: ALL, label: 'Todo o mês' },
    ...periods.map((period, index) => ({
      value: String(period.key),
      label: `Período ${index + 1}, ${formatPeriodDays(period)}`
    }))
  ]
  const stageOptions = [
    { value: ALL, label: 'Todas as etapas' },
    ...Array.from({ length: rotationStages }, (_, index) => ({
      value: String(index + 1),
      label: `Etapa ${getStageLabel(index + 1)}`
    }))
  ]
  const canAddVariant = periods.length > 0 || rotationStages > 0

  return (
    <>
      <input type="hidden" name="periods" value={toPeriodsValue(periods)} />
      <input
        type="hidden"
        name="variants"
        value={toVariantsValue(variants, periods, workdays)}
      />
      <section
        aria-labelledby={`${id}-periods-title`}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <h3 id={`${id}-periods-title`} className="text-sm font-medium">
            Períodos do mês
          </h3>
          <p className="text-sm text-muted-foreground">
            Opcional. Um período tem horários próprios nos dias do mês, como do
            dia 11 ao 26, com as mesmas folgas. Um fim antes do início passa
            para o mês seguinte, como do dia 27 ao 10. Adicione os horários do
            período em “Horários próprios”, abaixo. Os dias fora dos períodos
            seguem os horários de cima ou, no revezamento, os da etapa.
          </p>
        </div>
        {periods.map((period, index) => {
          const label = `Período ${index + 1}`
          const periodId = `${id}-period-${period.key}`
          return (
            <div
              key={period.key}
              role="group"
              aria-labelledby={`${periodId}-label`}
              className="flex flex-col gap-3 rounded-lg border p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span id={`${periodId}-label`} className="text-sm font-medium">
                  {label}
                </span>
                <IconButton
                  tooltip="Remover"
                  type="button"
                  variant="ghost"
                  aria-label={`Remover o ${label.toLowerCase()}`}
                  onClick={() => {
                    removePeriod(period.key)
                    focusById(`${id}-add-period`)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id={`${periodId}-start`}
                  name={`${periodId}-start`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={DAYS_PER_MONTH}
                  label="Do dia"
                  value={period.startDay}
                  onChange={(event) =>
                    updatePeriod(period.key, (current) => ({
                      ...current,
                      startDay: event.target.value
                    }))
                  }
                />
                <FormField
                  id={`${periodId}-end`}
                  name={`${periodId}-end`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={DAYS_PER_MONTH}
                  label="Até o dia"
                  description="Um dia que o mês não tem vale como o último."
                  value={period.endDay}
                  onChange={(event) =>
                    updatePeriod(period.key, (current) => ({
                      ...current,
                      endDay: event.target.value
                    }))
                  }
                />
              </div>
              {period.months.map((month, monthIndex) => (
                <PeriodMonthRow
                  key={month.key}
                  id={`${periodId}-month-${month.key}`}
                  label={`Datas de um mês do ${label.toLowerCase()} (${monthIndex + 1})`}
                  month={month}
                  onChange={(changed) =>
                    updatePeriod(period.key, (current) => ({
                      ...current,
                      months: current.months.map((item) =>
                        item.key === changed.key ? changed : item
                      )
                    }))
                  }
                  onRemove={() => {
                    updatePeriod(period.key, (current) => ({
                      ...current,
                      months: current.months.filter(
                        (item) => item.key !== month.key
                      )
                    }))
                    focusById(`${periodId}-add-month`)
                  }}
                />
              ))}
              <Button
                id={`${periodId}-add-month`}
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                aria-describedby={`${periodId}-months-description`}
                onClick={() => {
                  const key = takeKey()
                  updatePeriod(period.key, (current) => ({
                    ...current,
                    months: [
                      ...current.months,
                      { key, month: '', startDate: '', endDate: '' }
                    ]
                  }))
                }}
              >
                <Plus aria-hidden="true" />
                Adicionar datas de um mês
              </Button>
              <p
                id={`${periodId}-months-description`}
                className="-mt-2 text-sm text-muted-foreground"
              >
                Num mês em que o período começou ou terminou em outra data. As
                datas valem no lugar dos dias do período que começa nesse mês.
              </p>
            </div>
          )
        })}
        <Button
          id={`${id}-add-period`}
          type="button"
          variant="outline"
          className="self-start"
          onClick={() =>
            setPeriods((current) => [
              ...current,
              { key: takeKey(), startDay: '', endDay: '', months: [] }
            ])
          }
        >
          <Plus aria-hidden="true" />
          Adicionar período
        </Button>
        <ErrorMessage id={`${id}-periods-error`} error={errors.periods} />
      </section>
      <Select
        id={`${id}-rotation-stages`}
        name="rotationStages"
        label="Revezamento mensal"
        placeholder="Selecione as etapas"
        description="Opcional. Cada funcionário começa numa etapa e passa para a seguinte a cada mês, com os horários dela. Num período que passa de um mês para o outro, vale a etapa do mês em que ele começa."
        options={STAGE_OPTIONS}
        defaultValue={String(rotationStages)}
        resetKey="rotation-stages"
        onValueChange={changeStages}
        error={errors.rotationStages}
      />
      <section
        aria-labelledby={`${id}-variants-title`}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-col gap-1">
          <h3 id={`${id}-variants-title`} className="text-sm font-medium">
            Horários próprios
          </h3>
          <p className="text-sm text-muted-foreground">
            {canAddVariant
              ? 'Os horários de um período, de uma etapa ou dos dois, que começam iguais aos de cima. Vale o mais específico: o do período na etapa, o do período, o da etapa e, sem nenhum, o de cima.'
              : 'Cadastre um período do mês ou o revezamento mensal para dar horários próprios a eles.'}
          </p>
        </div>
        {variants.map((variant, index) => {
          const label = `Horário próprio ${index + 1}`
          const variantId = `${id}-variant-${variant.key}`
          return (
            <div
              key={variant.key}
              role="group"
              aria-labelledby={`${variantId}-label`}
              className="flex flex-col gap-3 rounded-lg border p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span id={`${variantId}-label`} className="text-sm font-medium">
                  {label}
                </span>
                <IconButton
                  tooltip="Remover"
                  type="button"
                  variant="ghost"
                  aria-label={`Remover o ${label.toLowerCase()}`}
                  onClick={() => {
                    setVariants((current) =>
                      current.filter(({ key }) => key !== variant.key)
                    )
                    focusById(`${id}-add-variant`)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  id={`${variantId}-period`}
                  label="Período"
                  placeholder="Selecione o período"
                  options={periodOptions}
                  defaultValue={
                    variant.periodKey === null ? ALL : String(variant.periodKey)
                  }
                  resetKey={`${variant.key}-period`}
                  onValueChange={(value) =>
                    updateVariant(variant.key, (current) => ({
                      ...current,
                      periodKey: value === ALL || !value ? null : Number(value)
                    }))
                  }
                />
                {rotationStages > 0 && (
                  <Select
                    id={`${variantId}-stage`}
                    label="Etapa"
                    placeholder="Selecione a etapa"
                    options={stageOptions}
                    defaultValue={
                      variant.stage === null ? ALL : String(variant.stage)
                    }
                    resetKey={`${variant.key}-stage`}
                    onValueChange={(value) =>
                      updateVariant(variant.key, (current) => ({
                        ...current,
                        stage: value === ALL || !value ? null : Number(value)
                      }))
                    }
                  />
                )}
              </div>
              {baseGroups.map((group) => {
                const [firstDay] = group.cycleDays
                const day = variant.days[firstDay] ?? {
                  times: group.times,
                  normal: group.normal
                }
                const groupLabel = `${label}, ${group.label}`
                const setDay = (times: TTimes, normal: string): void =>
                  updateVariant(variant.key, (current) => ({
                    ...current,
                    days: {
                      ...current.days,
                      ...Object.fromEntries(
                        group.cycleDays.map((cycleDay) => [
                          cycleDay,
                          { times, normal }
                        ])
                      )
                    }
                  }))
                return (
                  <div key={group.key} className="flex flex-col gap-2">
                    <span className="text-xs font-medium">{group.label}</span>
                    <TimeInputs
                      label={groupLabel}
                      times={day.times}
                      errors={[]}
                      errorId={`${variantId}-error`}
                      onChange={(field, value) =>
                        setDay({ ...day.times, [field]: value }, day.normal)
                      }
                    />
                    <NormalInput
                      id={`${variantId}-${group.key}-normal`}
                      label={groupLabel}
                      value={day.normal}
                      onChange={(value) => setDay(day.times, value)}
                    />
                  </div>
                )
              })}
            </div>
          )
        })}
        {canAddVariant && (
          <Button
            id={`${id}-add-variant`}
            type="button"
            variant="outline"
            className="self-start"
            onClick={() =>
              setVariants((current) => [
                ...current,
                {
                  key: takeKey(),
                  periodKey: periods[0]?.key ?? null,
                  stage: periods.length > 0 ? null : 1,
                  days: {}
                }
              ])
            }
          >
            <Plus aria-hidden="true" />
            Adicionar horário próprio
          </Button>
        )}
        <ErrorMessage id={`${id}-variants-error`} error={errors.variants} />
      </section>
    </>
  )
}
