'use client'

import { ChevronRight, TriangleAlert } from 'lucide-react'
import { useActionState, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  SettingsFooter,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/app/components/ui/shadcn/collapsible'
import { showActionError } from '@/app/utils/action-error'
import type { JourneyRules } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  LEGAL_DAILY_TOLERANCE,
  LEGAL_PUNCH_TOLERANCE,
  MAX_BREAK_SHIFT,
  MAX_EXTRA_MINUTES,
  MAX_EXTRA_MINUTES_DAYS,
  MAX_PAID_BREAK,
  MAX_TOLERANCE,
  MIN_BREAK_LIMIT
} from '@/models/journey-rules/utils'

import { save } from './actions'
import type { TJourneyRulesFormState, TJourneyRulesFormValues } from './types'

const toFormValues = (rules: JourneyRules): TJourneyRulesFormValues => ({
  punchTolerance: String(rules.punchTolerance),
  dailyTolerance: String(rules.dailyTolerance),
  maxLunch: minutesToTime(rules.maxLunch),
  maxContinuousWork: minutesToTime(rules.maxContinuousWork),
  minBreak: minutesToTime(rules.minBreak),
  minRestBetweenJourneys: minutesToTime(rules.minRestBetweenJourneys),
  maxDailyOvertime: minutesToTime(rules.maxDailyOvertime),
  maxBreakShift: String(rules.maxBreakShift),
  maxPaidBreak: String(rules.maxPaidBreak),
  extraMinutesLimit: String(rules.extraMinutesLimit ?? ''),
  extraMinutesMinDays: String(rules.extraMinutesMinDays)
})

// Only warned about, never refused, so they start closed
const WARNING_FIELDS = [
  'maxLunch',
  'maxContinuousWork',
  'maxBreakShift',
  'maxPaidBreak',
  'extraMinutesLimit',
  'extraMinutesMinDays'
] as const

const isAbove = (value: string | undefined, limit: number): boolean =>
  !!value?.trim() && Number(value) > limit

const ToleranceWarning = () => (
  <Alert variant="warning" role={undefined}>
    <TriangleAlert aria-hidden="true" />
    <AlertTitle>A tolerância passa do limite da CLT</AlertTitle>
    <AlertDescription>
      {`A CLT não conta como atraso nem como hora extra até ${LEGAL_PUNCH_TOLERANCE} minutos por batida e ${LEGAL_DAILY_TOLERANCE} por dia (art. 58, § 1º). Uma tolerância maior só vale se estiver na convenção ou no acordo coletivo da empresa, e a Justiça do Trabalho ainda diverge sobre ela.`}
    </AlertDescription>
  </Alert>
)

export const JourneyRulesForm = ({
  journeyRules
}: {
  journeyRules: JourneyRules
}) => {
  const initialState: TJourneyRulesFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  const values = state.values ?? toFormValues(journeyRules)
  const [tolerances, setTolerances] = useState({
    punchTolerance: values.punchTolerance,
    dailyTolerance: values.dailyTolerance
  })
  const [isOpen, setIsOpen] = useState(false)
  const [previousState, setPreviousState] = useState(state)
  // A refused field must be reachable, so the warnings open once when one of them is refused, and
  // can still be closed after it
  if (previousState !== state) {
    setPreviousState(state)
    if (WARNING_FIELDS.some((field) => state.errors?.[field])) setIsOpen(true)
  }
  const showsToleranceWarning =
    isAbove(tolerances.punchTolerance, LEGAL_PUNCH_TOLERANCE) ||
    isAbove(tolerances.dailyTolerance, LEGAL_DAILY_TOLERANCE)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Regras salvas com sucesso!')
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state])

  return (
    <form
      key={journeyRules.updatedAt.toISOString()}
      ref={formReference}
      id="journey-rules-form"
      className="flex flex-col gap-12"
      action={formAction}
      noValidate
    >
      <SettingsSection
        title="Tolerâncias"
        description="As pequenas diferenças das batidas que não contam como atraso nem como hora extra."
      >
        <FormField
          layout="row"
          name="punchTolerance"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_TOLERANCE}
          label="Tolerância por batida (minutos)"
          description="A diferença em cada batida que não conta como atraso nem como hora extra."
          defaultValue={values.punchTolerance}
          error={state.errors?.punchTolerance}
          onChange={(event) =>
            setTolerances((current) => ({
              ...current,
              punchTolerance: event.target.value
            }))
          }
        />
        <FormField
          layout="row"
          name="dailyTolerance"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_TOLERANCE}
          label="Tolerância por dia (minutos)"
          description="A soma das diferenças do dia que não conta como atraso nem como hora extra."
          defaultValue={values.dailyTolerance}
          error={state.errors?.dailyTolerance}
          onChange={(event) =>
            setTolerances((current) => ({
              ...current,
              dailyTolerance: event.target.value
            }))
          }
        />
        {/* Always rendered, so screen readers announce the warning that appears while typing */}
        <div role="status" className="pb-5 empty:hidden">
          {showsToleranceWarning && <ToleranceWarning />}
        </div>
      </SettingsSection>
      <SettingsSection
        title="Limites da jornada"
        description="Os intervalos, os descansos e as horas extras que a CLT limita."
      >
        <FormField
          layout="row"
          name="minBreak"
          type="time"
          label="Intervalo mínimo"
          description={`O intervalo da jornada acima de 6 horas. A CLT pede 1 hora, e a convenção pode reduzi-lo até ${MIN_BREAK_LIMIT} minutos. O intervalo não concedido é pago com 50% de adicional e aparece à parte no relatório de horas (em horas e minutos, por exemplo 01:00).`}
          defaultValue={values.minBreak}
          error={state.errors?.minBreak}
        />
        <FormField
          layout="row"
          name="minRestBetweenJourneys"
          type="time"
          label="Descanso mínimo entre jornadas"
          description="O tempo entre a saída de um dia e a entrada do dia seguinte, 11 horas pela CLT (em horas e minutos, por exemplo 11:00)."
          defaultValue={values.minRestBetweenJourneys}
          error={state.errors?.minRestBetweenJourneys}
        />
        <FormField
          layout="row"
          name="maxDailyOvertime"
          type="time"
          label="Horas extras máximas por dia"
          description="O limite de horas extras do dia, 2 horas pela CLT. A página Expedientes avisa quando a jornada da escala passa da jornada diária máxima mais esse limite, e Registros de Ponto, quando as horas extras do dia passam dele (em horas e minutos, por exemplo 02:00)."
          defaultValue={values.maxDailyOvertime}
          error={state.errors?.maxDailyOvertime}
        />
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className="group/collapsible-trigger -mx-2.5 my-2 justify-start"
              />
            }
          >
            <ChevronRight
              aria-hidden="true"
              className="transition-transform duration-200 group-data-panel-open/collapsible-trigger:rotate-90"
            />
            {`Avisos das escalas e das batidas (${WARNING_FIELDS.length})`}
          </CollapsibleTrigger>
          {/* Kept mounted, so the closed fields are still sent with the form, and found by the page search */}
          <CollapsibleContent hiddenUntilFound>
            <FormField
              layout="row"
              name="maxLunch"
              type="time"
              label="Pausa máxima"
              description="A página Expedientes avisa quando a pausa passa disso (em horas e minutos, por exemplo 02:00)."
              defaultValue={values.maxLunch}
              error={state.errors?.maxLunch}
            />
            <FormField
              layout="row"
              name="maxContinuousWork"
              type="time"
              label="Tempo máximo sem pausa"
              description="A página Expedientes avisa quando um turno passa disso (em horas e minutos, por exemplo 02:00)."
              defaultValue={values.maxContinuousWork}
              error={state.errors?.maxContinuousWork}
            />
            <FormField
              layout="row"
              name="maxBreakShift"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_BREAK_SHIFT}
              label="Intervalo fora do horário (minutos)"
              description="Registros de Ponto e Intervalos avisam quando o intervalo batido começa mais longe que isso do intervalo da escala. É só um aviso, já que a CLT pede a duração do intervalo, não o horário."
              defaultValue={values.maxBreakShift}
              error={state.errors?.maxBreakShift}
            />
            <FormField
              layout="row"
              name="maxPaidBreak"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_PAID_BREAK}
              label="Alerta de pausa remunerada longa (minutos)"
              description="Com as pausas remuneradas ligadas no regime de jornada, Registros de Ponto avisa da pausa mais longa que isso. A pausa continua paga inteira."
              defaultValue={values.maxPaidBreak}
              error={state.errors?.maxPaidBreak}
            />
            <FormField
              layout="row"
              name="extraMinutesLimit"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_EXTRA_MINUTES}
              label="Alerta de minutos extras (minutos)"
              description="Registros de Ponto avisa do dia com hora extra não planejada de até esse tempo, em geral de quem bate o ponto um pouco antes da entrada ou depois da saída. Os minutos continuam contando como hora extra. Deixe em branco para desligar o alerta."
              defaultValue={values.extraMinutesLimit}
              error={state.errors?.extraMinutesLimit}
            />
            <FormField
              layout="row"
              name="extraMinutesMinDays"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_EXTRA_MINUTES_DAYS}
              label="Dias com minutos extras no mês"
              description="Pendências lista o funcionário a partir desse número de dias com o alerta de minutos extras no mês."
              defaultValue={values.extraMinutesMinDays}
              error={state.errors?.extraMinutesMinDays}
            />
          </CollapsibleContent>
        </Collapsible>
      </SettingsSection>
      <SettingsFooter>
        <Button type="submit" disabled={pending} focusableWhenDisabled>
          <PendingContent pending={pending}>Salvar regras</PendingContent>
        </Button>
      </SettingsFooter>
    </form>
  )
}
