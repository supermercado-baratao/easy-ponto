'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { useResetKey } from '@/app/hooks/use-reset-key'
import { showActionError } from '@/app/utils/action-error'
import { DISMISSAL_REASON_LABELS } from '@/app/utils/dismissal'
import { HOLIDAY_SCHEDULE_LABELS } from '@/app/utils/holiday'
import {
  ABSENCE_FALLBACK_LABELS,
  ABSENCE_TREATMENT_LABELS,
  BANK_BASIS_LABELS,
  BANK_DEADLINE_MODE_LABELS,
  EXCEPTION_LABELS,
  HOLIDAY_REST_MODE_LABELS,
  HOLIDAY_TREATMENT_LABELS,
  OVERTIME_DESTINATION_LABELS,
  PART_TIME_OVERTIME_DESTINATION_LABELS,
  WEEKLY_LIMIT_MODE_LABELS,
  WEEKLY_REST_LOSS_LABELS,
  WEEKLY_REST_MODE_LABELS
} from '@/app/utils/journey-regime'
import { getOvertimeLabel } from '@/app/utils/overtime'
import {
  ABSENCE_FALLBACKS,
  ABSENCE_TREATMENTS,
  BANK_BASES,
  BANK_DEADLINE_MODES,
  EXCEPTION_BASES,
  getBankDeadlineModes,
  HOLIDAY_REST_MODES,
  HOLIDAY_SCHEDULES,
  HOLIDAY_TREATMENTS,
  MAX_BANK_DEADLINE_DAYS,
  MAX_BANK_DEADLINE_MONTHS,
  MAX_NIGHT_PERCENTAGE,
  MAX_SUNDAY_REST_INTERVAL,
  MAX_WEEKLY_RESTS,
  MAX_WORKDAYS_IN_A_ROW,
  NO_EXCEPTION,
  OVERTIME_DESTINATIONS,
  PART_TIME_OVERTIME_DESTINATIONS,
  type TBankBasis,
  usesHoursBank,
  WEEKLY_LIMIT_MODES,
  WEEKLY_REST_LOSSES,
  WEEKLY_REST_MODES
} from '@/models/journey-regime/utils'
import { MAX_PAID_BREAK } from '@/models/journey-rules/utils'
import { DISMISSAL_REASONS } from '@/models/user/utils'

import { save } from './actions'
import type { TRegimeVersionFormState, TRegimeVersionFormValues } from './types'

const WEEKLY_LIMIT_MODE_OPTIONS = WEEKLY_LIMIT_MODES.map((mode) => ({
  value: mode,
  label: WEEKLY_LIMIT_MODE_LABELS[mode]
}))

const WEEKLY_REST_MODE_OPTIONS = WEEKLY_REST_MODES.map((mode) => ({
  value: mode,
  label: WEEKLY_REST_MODE_LABELS[mode]
}))

const OVERTIME_DESTINATION_OPTIONS = OVERTIME_DESTINATIONS.map(
  (destination) => ({
    value: destination,
    label: OVERTIME_DESTINATION_LABELS[destination]
  })
)

const PART_TIME_OVERTIME_DESTINATION_OPTIONS =
  PART_TIME_OVERTIME_DESTINATIONS.map((destination) => ({
    value: destination,
    label: PART_TIME_OVERTIME_DESTINATION_LABELS[destination]
  }))

const BANK_BASIS_OPTIONS = BANK_BASES.map((basis) => ({
  value: basis,
  label: BANK_BASIS_LABELS[basis]
}))

const BANK_DEADLINE_MODE_OPTIONS = BANK_DEADLINE_MODES.map((mode) => ({
  value: mode,
  label: BANK_DEADLINE_MODE_LABELS[mode]
}))

const parseBankBasis = (value: string | undefined): TBankBasis | undefined =>
  BANK_BASES.find((basis) => basis === value)

const ABSENCE_TREATMENT_OPTIONS = ABSENCE_TREATMENTS.map((treatment) => ({
  value: treatment,
  label: ABSENCE_TREATMENT_LABELS[treatment]
}))

const ABSENCE_FALLBACK_OPTIONS = ABSENCE_FALLBACKS.map((fallback) => ({
  value: fallback,
  label: ABSENCE_FALLBACK_LABELS[fallback]
}))

const WEEKLY_REST_LOSS_OPTIONS = WEEKLY_REST_LOSSES.map((loss) => ({
  value: loss,
  label: WEEKLY_REST_LOSS_LABELS[loss]
}))

const HOLIDAY_SCHEDULE_OPTIONS = HOLIDAY_SCHEDULES.map((value) => ({
  value,
  label: HOLIDAY_SCHEDULE_LABELS[value]
}))

const HOLIDAY_TREATMENT_OPTIONS = HOLIDAY_TREATMENTS.map((treatment) => ({
  value: treatment,
  label: HOLIDAY_TREATMENT_LABELS[treatment]
}))

const HOLIDAY_REST_MODE_OPTIONS = HOLIDAY_REST_MODES.map((mode) => ({
  value: mode,
  label: HOLIDAY_REST_MODE_LABELS[mode]
}))

const EXCEPTION_OPTIONS = ([NO_EXCEPTION, ...EXCEPTION_BASES] as const).map(
  (basis) => ({
    value: basis,
    label: EXCEPTION_LABELS[basis]
  })
)

const toggle = (list: string[], value: string, checked: boolean): string[] =>
  checked ? [...list, value] : list.filter((item) => item !== value)

const PolicyHiddenInputs = ({
  percentage,
  ratio
}: {
  percentage: string
  ratio: string
}) => (
  <>
    <input type="hidden" name="policyPercentages[]" value={percentage} />
    <input type="hidden" name="policyRatios[]" value={ratio} />
  </>
)

export const RegimeVersionForm = ({
  defaultValues,
  percentages,
  onSaved
}: {
  defaultValues: TRegimeVersionFormValues
  percentages: number[]
  onSaved: () => void
}) => {
  const initialState: TRegimeVersionFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const resetKey = useResetKey(state)
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const [destination, setDestination] = useState(
    values.overtimeDestination ?? 'bank'
  )
  const [paidPercentages, setPaidPercentages] = useState(
    values.paidPercentages ?? []
  )
  const [discountedReasons, setDiscountedReasons] = useState(
    values.discountedReasons ?? []
  )
  const [bankBasis, setBankBasis] = useState(parseBankBasis(values.bankBasis))
  const [deadlineMode, setDeadlineMode] = useState(
    values.bankDeadlineMode ?? ''
  )
  const [absenceTreatment, setAbsenceTreatment] = useState(
    values.absenceTreatment ?? 'bank'
  )
  const [absenceFallback, setAbsenceFallback] = useState(
    values.absenceFallback ?? ''
  )
  const [holidayTreatment, setHolidayTreatment] = useState(
    values.holidayTreatment ?? 'overtime'
  )
  const [holidayRestMode, setHolidayRestMode] = useState(
    values.holidayRestMode ?? ''
  )
  const [nightWork, setNightWork] = useState(values.nightWork === 'true')
  const [nightReducedHour, setNightReducedHour] = useState(
    values.nightReducedHour === 'true'
  )
  const [nightExtension, setNightExtension] = useState(
    values.nightExtension === 'true'
  )
  const [paidBreaks, setPaidBreaks] = useState(values.paidBreaks === 'true')
  const hasBank = usesHoursBank({
    overtimeDestination: destination,
    absenceTreatment,
    absenceFallback,
    holidayTreatment
  })
  const deadlineModes = bankBasis ? getBankDeadlineModes(bankBasis) : []
  const maxMonths = bankBasis ? MAX_BANK_DEADLINE_MONTHS[bankBasis] : 0
  const maxDays = bankBasis ? MAX_BANK_DEADLINE_DAYS[bankBasis] : 0
  const [ratios, setRatios] = useState(() =>
    Object.fromEntries(
      percentages.map((percentage) => {
        const index = values.policyPercentages?.indexOf(String(percentage))
        return [
          String(percentage),
          index === undefined || index === -1
            ? '1'
            : (values.policyRatios?.[index] ?? '1')
        ]
      })
    )
  )
  const getRatio = (percentage: string): string => ratios[percentage] ?? '1'
  const isPaid = (percentage: string): boolean =>
    destination === 'pay' ||
    (destination === 'mixed' && paidPercentages.includes(percentage))

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Versão salva com sucesso!')
      onSaved()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"]'
        )
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onSaved])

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
        {/* React resets the form after the action, which unchecks the inputs of the checkboxes, so the list goes in hidden inputs */}
        {paidPercentages.map((percentage) => (
          <input
            key={percentage}
            type="hidden"
            name="paidPercentages[]"
            value={percentage}
          />
        ))}
        {discountedReasons.map((reason) => (
          <input
            key={reason}
            type="hidden"
            name="discountedReasons[]"
            value={reason}
          />
        ))}
        <FormField
          id={`${id}-start-date`}
          name="startDate"
          type="date"
          label="Vigente a partir de"
          description="A versão anterior continua valendo nos dias antes dela."
          defaultValue={values.startDate}
          error={state.errors?.startDate}
        />
        <div className="grid grid-cols-2 items-start gap-4">
          <FormField
            id={`${id}-daily-limit`}
            name="dailyLimit"
            type="time"
            label="Limite diário"
            description="Da jornada normal, sem as horas extras. Por exemplo, 08:24 numa 5x2 de 42 horas."
            defaultValue={values.dailyLimit}
            error={state.errors?.dailyLimit}
          />
          <FormField
            id={`${id}-weekly-limit`}
            name="weeklyLimit"
            label="Limite semanal"
            description="Em horas e minutos, por exemplo 42:00."
            defaultValue={values.weeklyLimit}
            error={state.errors?.weeklyLimit}
          />
        </div>
        <Select
          id={`${id}-weekly-limit-mode`}
          name="weeklyLimitMode"
          label="Medir o limite semanal por"
          placeholder="Selecione como medir"
          options={WEEKLY_LIMIT_MODE_OPTIONS}
          defaultValue={values.weeklyLimitMode}
          description="As escalas compensadas no mês, como a 12x36, sempre usam a média semanal do mês."
          error={state.errors?.weeklyLimitMode}
        />
        <FormField
          id={`${id}-weekly-rests`}
          name="weeklyRests"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_WEEKLY_RESTS}
          label="Descansos por semana"
          defaultValue={values.weeklyRests}
          error={state.errors?.weeklyRests}
        />
        <Select
          id={`${id}-weekly-rest-mode`}
          name="weeklyRestMode"
          label="Contar os descansos por"
          placeholder="Selecione como contar"
          options={WEEKLY_REST_MODE_OPTIONS}
          defaultValue={values.weeklyRestMode}
          description={`A média do mês é o regime compensatório de um acordo ou convenção coletiva. Por exemplo, para 2 por semana: 9 descansos nos meses de 29, 30 ou 31 dias e 8 em fevereiro de 28 dias. Com a folga movida compensada no mesmo mês, a escala tem os descansos de cada semana, e cada folga da escala que vira trabalho tem outra no mesmo mês. Nos dois casos, são no máximo ${MAX_WORKDAYS_IN_A_ROW} dias de trabalho seguidos.`}
          error={state.errors?.weeklyRestMode}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">
            Domingo de descanso, no máximo a cada quantas semanas
          </legend>
          <div className="grid grid-cols-2 items-start gap-4">
            <FormField
              id={`${id}-sunday-rest-interval`}
              name="sundayRestInterval"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SUNDAY_REST_INTERVAL}
              label="Todos"
              description="Pela regra geral, 4. No comércio, 3 (Lei 10.101/2000)."
              defaultValue={values.sundayRestInterval}
              error={state.errors?.sundayRestInterval}
            />
            <FormField
              id={`${id}-women-sunday-rest-interval`}
              name="womenSundayRestInterval"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SUNDAY_REST_INTERVAL}
              label="Mulheres"
              description="Quinzenal, 2 (CLT, art. 386)."
              defaultValue={values.womenSundayRestInterval}
              error={state.errors?.womenSundayRestInterval}
            />
          </div>
        </fieldset>
        <Select
          id={`${id}-overtime-destination`}
          name="overtimeDestination"
          label="Destino da hora extra"
          placeholder="Selecione o destino"
          options={OVERTIME_DESTINATION_OPTIONS}
          defaultValue={values.overtimeDestination ?? 'bank'}
          onValueChange={(value) => {
            if (value) setDestination(value)
          }}
          description="A hora extra paga não entra no banco: o relatório de horas a mostra nas horas a pagar, por adicional."
          error={state.errors?.overtimeDestination}
        />
        {destination === 'pay' ? (
          percentages
            .map(String)
            .map((percentage) => (
              <PolicyHiddenInputs
                key={percentage}
                percentage={percentage}
                ratio={getRatio(percentage)}
              />
            ))
        ) : (
          // A fieldset takes no aria-invalid, so it gets the focus and the description of its error itself
          <FieldSet
            tabIndex={-1}
            data-invalid={!!state.errors?.policyRatios}
            aria-describedby={
              state.errors?.policyRatios ? `${id}-ratios-error` : undefined
            }
          >
            <FieldLegend variant="label">Proporção da compensação</FieldLegend>
            <FieldDescription>
              Quanto vale no banco cada hora extra, por exemplo 1,5 para uma
              hora e meia de folga por hora.
            </FieldDescription>
            <div className="flex flex-col gap-3">
              {percentages.map(String).map((percentage) => {
                const label = getOvertimeLabel(Number(percentage))
                const paid = isPaid(percentage)
                return (
                  <div
                    key={percentage}
                    className="grid grid-cols-2 items-end gap-4"
                  >
                    {paid ? (
                      <>
                        <PolicyHiddenInputs
                          percentage={percentage}
                          ratio={getRatio(percentage)}
                        />
                        <p className="flex h-9 items-center text-sm">
                          {`${label}: paga`}
                        </p>
                      </>
                    ) : (
                      <>
                        <input
                          type="hidden"
                          name="policyPercentages[]"
                          value={percentage}
                        />
                        <FormField
                          id={`${id}-ratio-${percentage}`}
                          name="policyRatios[]"
                          inputMode="decimal"
                          label={label}
                          value={getRatio(percentage)}
                          onChange={(event) => {
                            const { value } = event.target
                            setRatios((current) => ({
                              ...current,
                              [percentage]: value
                            }))
                          }}
                        />
                      </>
                    )}
                    {destination === 'mixed' && (
                      <Label className="h-9 font-normal">
                        <Checkbox
                          key={resetKey}
                          checked={paidPercentages.includes(percentage)}
                          onCheckedChange={(checked) =>
                            setPaidPercentages((current) =>
                              toggle(current, percentage, checked)
                            )
                          }
                        />
                        Pagar
                        <span className="sr-only">{` a ${label.toLowerCase()}`}</span>
                      </Label>
                    )}
                  </div>
                )
              })}
            </div>
            {state.errors?.policyRatios && (
              <FieldError id={`${id}-ratios-error`}>
                {state.errors.policyRatios}
              </FieldError>
            )}
          </FieldSet>
        )}
        <Select
          id={`${id}-part-time-overtime-destination`}
          name="partTimeOvertimeDestination"
          label="Hora extra do tempo parcial"
          placeholder="Selecione o destino"
          options={PART_TIME_OVERTIME_DESTINATION_OPTIONS}
          defaultValue={values.partTimeOvertimeDestination ?? 'pay'}
          description="A hora extra que não for compensada até o fim da semana seguinte é paga (CLT, art. 58-A, §§ 3º e 5º)."
          error={state.errors?.partTimeOvertimeDestination}
        />
        <Select
          id={`${id}-absence-treatment`}
          name="absenceTreatment"
          label="Falta injustificada"
          placeholder="Selecione o tratamento"
          options={ABSENCE_TREATMENT_OPTIONS}
          defaultValue={values.absenceTreatment ?? 'bank'}
          onValueChange={(value) => {
            if (value) setAbsenceTreatment(value)
          }}
          description="A falta descontada do salário tira o descanso semanal remunerado da semana (Lei 605/1949, art. 6º) e conta para o 13º e as férias. Usar uma folga depende de o acordo coletivo permitir adiar as folgas no mês."
          error={state.errors?.absenceTreatment}
        />
        {absenceTreatment === 'rest' && (
          <Select
            id={`${id}-absence-fallback`}
            name="absenceFallback"
            label="Quando não houver folga a usar"
            placeholder="Selecione o tratamento"
            options={ABSENCE_FALLBACK_OPTIONS}
            defaultValue={values.absenceFallback || undefined}
            onValueChange={(value) => {
              if (value) setAbsenceFallback(value)
            }}
            description="Vale também para a falta em que ninguém usou a folga."
            error={state.errors?.absenceFallback}
          />
        )}
        <Select
          id={`${id}-weekly-rest-loss`}
          name="weeklyRestLoss"
          label="Perda do descanso semanal remunerado"
          placeholder="Selecione o que tira o descanso"
          options={WEEKLY_REST_LOSS_OPTIONS}
          defaultValue={values.weeklyRestLoss ?? 'absence'}
          description="Quem não cumpre integralmente o horário da semana perde a remuneração do descanso semanal e dos feriados dela (Lei 605/1949, art. 6º). O atraso e a saída antecipada contam só fora da tolerância e sem abono. Confirme com a contabilidade."
          error={state.errors?.weeklyRestLoss}
        />
        <Select
          id={`${id}-holiday-schedule`}
          name="holidaySchedule"
          label="Escala no feriado"
          placeholder="Selecione quem trabalha no feriado"
          options={HOLIDAY_SCHEDULE_OPTIONS}
          defaultValue={values.holidaySchedule || undefined}
          description="Com Folga, só trabalha no feriado quem for escalado para ele, em Feriados ou no calendário. Sem uma escolha, o feriado segue a escala. Um feriado pode ter a própria regra, e o ponto facultativo e a 12x36 com os feriados compensados sempre seguem a escala."
          error={state.errors?.holidaySchedule}
        />
        <Select
          id={`${id}-holiday-treatment`}
          name="holidayTreatment"
          label="Feriado trabalhado"
          placeholder="Selecione o tratamento"
          options={HOLIDAY_TREATMENT_OPTIONS}
          defaultValue={values.holidayTreatment ?? 'overtime'}
          onValueChange={(value) => {
            if (value) setHolidayTreatment(value)
          }}
          description="Sem folga compensatória, o feriado trabalhado é pago em dobro (Lei 605/1949, art. 9º). A folga vale um dia, qualquer que seja o tempo trabalhado. No comércio, o trabalho no feriado depende da convenção coletiva e da lei municipal."
          error={state.errors?.holidayTreatment}
        />
        {holidayTreatment === 'rest' && (
          <Select
            id={`${id}-holiday-rest-mode`}
            name="holidayRestMode"
            label="Duração da folga creditada"
            placeholder="Selecione a duração"
            options={HOLIDAY_REST_MODE_OPTIONS}
            defaultValue={holidayRestMode || undefined}
            onValueChange={(value) => {
              if (value) setHolidayRestMode(value)
            }}
            description="O dia de trabalho da escala não conta o ajuste do feriado e, num dia de folga da escala, é o dia de trabalho mais comum dela."
            error={state.errors?.holidayRestMode}
          />
        )}
        {holidayTreatment === 'rest' && holidayRestMode === 'fixed' && (
          <FormField
            id={`${id}-holiday-rest-minutes`}
            name="holidayRestMinutes"
            type="time"
            label="Duração fixa"
            defaultValue={values.holidayRestMinutes}
            error={state.errors?.holidayRestMinutes}
          />
        )}
        <FormField
          id={`${id}-holiday-limit`}
          name="holidayLimit"
          type="time"
          label="Limite de horas no feriado (opcional)"
          description="A central de pendências avisa do feriado em que a escala do funcionário passa dele."
          defaultValue={values.holidayLimit}
          error={state.errors?.holidayLimit}
        />
        {/* Hidden instead of unmounted, so the choice survives switching the bank off and on: the
            schema ignores it while the version doesn't use the bank */}
        <div hidden={!hasBank} className="contents">
          <Select
            id={`${id}-bank-basis`}
            name="bankBasis"
            label="Base do banco de horas"
            placeholder="Selecione a base"
            options={BANK_BASIS_OPTIONS}
            defaultValue={values.bankBasis || undefined}
            onValueChange={(value) => {
              setBankBasis(parseBankBasis(value ?? undefined))
            }}
            description="O banco de horas só existe com um destes acordos, e cada um limita o prazo da compensação. A hora que vence sem compensar é paga pelo seu adicional. Confirme o acordo com a contabilidade."
            error={state.errors?.bankBasis}
          />
        </div>
        <div hidden={!hasBank || deadlineModes.length < 2} className="contents">
          <Select
            id={`${id}-bank-deadline-mode`}
            name="bankDeadlineMode"
            label="Prazo do banco de horas"
            placeholder="Selecione o prazo"
            options={BANK_DEADLINE_MODE_OPTIONS}
            defaultValue={values.bankDeadlineMode || undefined}
            onValueChange={(value) => {
              if (value) setDeadlineMode(value)
            }}
            error={state.errors?.bankDeadlineMode}
          />
        </div>
        {hasBank && bankBasis && maxMonths > 0 && deadlineMode === 'months' && (
          <FormField
            id={`${id}-bank-deadline-months`}
            name="bankDeadlineMonths"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxMonths}
            label="Meses"
            description={`No máximo ${maxMonths}.`}
            defaultValue={values.bankDeadlineMonths}
            error={state.errors?.bankDeadlineMonths}
          />
        )}
        {hasBank && bankBasis && maxDays > 0 && deadlineMode === 'days' && (
          <FormField
            id={`${id}-bank-deadline-days`}
            name="bankDeadlineDays"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxDays}
            label="Dias"
            description={`Contados do dia trabalhado: a hora pode ser compensada até o último dia. No máximo ${maxDays}.`}
            defaultValue={values.bankDeadlineDays}
            error={state.errors?.bankDeadlineDays}
          />
        )}
        {/* Hidden like the basis, so the limits survive switching the bank off and on */}
        <div hidden={!hasBank} className="contents">
          <FieldSet>
            <FieldLegend variant="label">Limites do saldo</FieldLegend>
            <FieldDescription>
              O teto e o piso dependem da convenção ou do acordo coletivo. Sem
              eles, o saldo só sai do banco pelo prazo da compensação.
            </FieldDescription>
            <FormField
              id={`${id}-bank-ceiling`}
              name="bankCeiling"
              label="Teto do saldo (opcional)"
              description="Em horas e minutos, por exemplo 40:00. O que passar dele sai do saldo e é pago como hora extra."
              defaultValue={values.bankCeiling}
              error={state.errors?.bankCeiling}
            />
            <FormField
              id={`${id}-bank-floor`}
              name="bankFloor"
              label="Piso do saldo negativo (opcional)"
              description="Em horas e minutos, por exemplo 20:00. O que passar dele sai do saldo e é descontado do salário."
              defaultValue={values.bankFloor}
              error={state.errors?.bankFloor}
            />
          </FieldSet>
        </div>
        <FieldSet
          tabIndex={-1}
          data-invalid={!!state.errors?.discountedReasons}
          aria-describedby={
            state.errors?.discountedReasons
              ? `${id}-discounted-reasons-error`
              : undefined
          }
        >
          <FieldLegend variant="label">
            Descontar o saldo negativo na rescisão
          </FieldLegend>
          <FieldDescription>
            O saldo positivo é pago como hora extra (CLT, art. 59, § 3º). A lei
            não trata do negativo: o desconto depende do acordo ou da convenção
            coletiva, que costuma separar os motivos do desligamento. Nos
            motivos desmarcados, o saldo negativo é zerado.
          </FieldDescription>
          <div className="flex flex-col gap-3">
            {DISMISSAL_REASONS.map((reason) => (
              <Label key={reason} className="font-normal">
                <Checkbox
                  key={resetKey}
                  checked={discountedReasons.includes(reason)}
                  onCheckedChange={(checked) =>
                    setDiscountedReasons((current) =>
                      toggle(current, reason, checked)
                    )
                  }
                />
                {DISMISSAL_REASON_LABELS[reason]}
              </Label>
            ))}
          </div>
          {state.errors?.discountedReasons && (
            <FieldError id={`${id}-discounted-reasons-error`}>
              {state.errors.discountedReasons}
            </FieldError>
          )}
        </FieldSet>
        <Select
          id={`${id}-exception-basis`}
          name="exceptionBasis"
          label="Registro de ponto por exceção"
          placeholder="Selecione a base"
          options={EXCEPTION_OPTIONS}
          defaultValue={values.exceptionBasis ?? NO_EXCEPTION}
          description="O dia de trabalho sem batida vale como cumprido pela escala, e a falta é registrada em Registros de Ponto. Um dia com batida conta só pelas batidas, então o funcionário bate a jornada inteira dele. Vale para toda a empresa: no acordo individual, confirme que todos assinaram (CLT, art. 74, § 4º)."
          error={state.errors?.exceptionBasis}
        />
        <div className="grid gap-3">
          <input type="hidden" name="nightWork" value={String(nightWork)} />
          <Label className="font-normal">
            <Checkbox
              key={resetKey}
              checked={nightWork}
              onCheckedChange={setNightWork}
              aria-describedby={`${id}-night-work-description`}
            />
            Calcular o trabalho noturno
          </Label>
          <p
            id={`${id}-night-work-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            O trabalho urbano das 22:00 às 05:00 tem a hora de 52min30s e um
            adicional de pelo menos 20% (CLT, art. 73). O rural tem outros
            horários, sem a hora reduzida (Lei 5.889/1973, art. 7º).
          </p>
        </div>
        {nightWork && (
          <FieldSet>
            <FieldLegend variant="label">Trabalho noturno</FieldLegend>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                id={`${id}-night-start`}
                name="nightStart"
                type="time"
                label="Início"
                defaultValue={values.nightStart}
                error={state.errors?.nightStart}
              />
              <FormField
                id={`${id}-night-end`}
                name="nightEnd"
                type="time"
                label="Fim"
                defaultValue={values.nightEnd}
                error={state.errors?.nightEnd}
              />
            </div>
            <FormField
              id={`${id}-night-percentage`}
              name="nightPercentage"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_NIGHT_PERCENTAGE}
              label="Adicional (%)"
              defaultValue={values.nightPercentage}
              error={state.errors?.nightPercentage}
            />
            <input
              type="hidden"
              name="nightReducedHour"
              value={String(nightReducedHour)}
            />
            <Label className="font-normal">
              <Checkbox
                key={resetKey}
                checked={nightReducedHour}
                onCheckedChange={setNightReducedHour}
              />
              Contar a hora noturna como 52min30s
            </Label>
            <div className="grid gap-3">
              <input
                type="hidden"
                name="nightExtension"
                value={String(nightExtension)}
              />
              <Label className="font-normal">
                <Checkbox
                  key={resetKey}
                  checked={nightExtension}
                  onCheckedChange={setNightExtension}
                  aria-describedby={`${id}-night-extension-description`}
                />
                Contar a prorrogação como noturna
              </Label>
              <p
                id={`${id}-night-extension-description`}
                className="-mt-1 text-sm text-muted-foreground"
              >
                As horas depois do fim, numa jornada que começou até o início do
                período, também são noturnas (TST, Súmula 60, II). Na escala
                compensada no mês (12x36), elas já estão na remuneração (CLT,
                art. 59-A, parágrafo único).
              </p>
            </div>
          </FieldSet>
        )}
        <div className="grid gap-3">
          <input type="hidden" name="paidBreaks" value={String(paidBreaks)} />
          <Label className="font-normal">
            <Checkbox
              key={resetKey}
              checked={paidBreaks}
              onCheckedChange={setPaidBreaks}
              aria-describedby={`${id}-paid-breaks-description`}
            />
            Pausas remuneradas
          </Label>
          <p
            id={`${id}-paid-breaks-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            As pausas curtas de café e lanche que a empresa concede além da lei
            contam como trabalhadas (TST, Súmula 118) e não são descontadas, nem
            a que passa do combinado. O funcionário bate a saída e a volta de
            cada uma, e as Regras da jornada dizem a partir de quanto a pausa
            gera o alerta.
          </p>
        </div>
        {paidBreaks && (
          <FormField
            id={`${id}-paid-break-max`}
            name="paidBreakMax"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PAID_BREAK}
            label="Duração máxima da pausa (minutos)"
            description={`O intervalo batido de até essa duração é uma pausa remunerada, e um mais longo, o intervalo da jornada. No máximo ${MAX_PAID_BREAK} minutos, já que a convenção pode reduzir o intervalo da jornada a 30.`}
            defaultValue={values.paidBreakMax}
            error={state.errors?.paidBreakMax}
          />
        )}
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar versão</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
