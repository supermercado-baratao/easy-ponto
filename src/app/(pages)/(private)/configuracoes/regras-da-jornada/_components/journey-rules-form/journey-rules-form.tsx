'use client'

import { TriangleAlert } from 'lucide-react'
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
      <SettingsSection title="Tolerâncias">
        <FormField
          layout="row"
          name="punchTolerance"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_TOLERANCE}
          label="Tolerância por batida (minutos)"
          description="Até essa diferença, a batida não conta como atraso nem como hora extra."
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
          description="O máximo que a soma das diferenças do dia pode ter."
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
          description={`Da jornada acima de 6 horas: 1 hora pela CLT, ou até ${MIN_BREAK_LIMIT} minutos pela convenção.`}
          defaultValue={values.minBreak}
          error={state.errors?.minBreak}
        />
        <FormField
          layout="row"
          name="minRestBetweenJourneys"
          type="time"
          label="Descanso mínimo entre jornadas"
          description="Da saída de um dia à entrada do seguinte: 11 horas pela CLT."
          defaultValue={values.minRestBetweenJourneys}
          error={state.errors?.minRestBetweenJourneys}
        />
        <FormField
          layout="row"
          name="maxDailyOvertime"
          type="time"
          label="Horas extras máximas por dia"
          description="O limite da CLT é de 2 horas. Acima dele, o sistema avisa."
          defaultValue={values.maxDailyOvertime}
          error={state.errors?.maxDailyOvertime}
        />
      </SettingsSection>
      <SettingsSection
        title="Avisos"
        description="Só avisam: nada é recusado nem muda nos cálculos."
      >
        <FormField
          layout="row"
          name="maxLunch"
          type="time"
          label="Pausa máxima"
          description="Expedientes avisa quando a pausa da escala passa disso."
          defaultValue={values.maxLunch}
          error={state.errors?.maxLunch}
        />
        <FormField
          layout="row"
          name="maxContinuousWork"
          type="time"
          label="Tempo máximo sem pausa"
          description="Expedientes avisa quando um turno passa disso."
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
          description="Avisa quando o intervalo batido começa mais longe que isso do previsto na escala."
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
          description="Avisa da pausa remunerada mais longa que isso. Ela continua paga inteira."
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
          description="Avisa do dia com hora extra não planejada de até esse tempo. Os minutos continuam contando. Deixe em branco para desligar."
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
          description="A partir de quantos dias no mês o funcionário aparece em Pendências."
          defaultValue={values.extraMinutesMinDays}
          error={state.errors?.extraMinutesMinDays}
        />
      </SettingsSection>
      <SettingsFooter>
        <Button type="submit" disabled={pending} focusableWhenDisabled>
          <PendingContent pending={pending}>Salvar regras</PendingContent>
        </Button>
      </SettingsFooter>
    </form>
  )
}
