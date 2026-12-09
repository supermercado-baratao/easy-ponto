'use client'

import { TriangleAlert } from 'lucide-react'
import { useActionState, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormCard, FormField } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import { CardContent, CardFooter } from '@/app/components/ui/shadcn/card'
import { showActionError } from '@/app/utils/action-error'
import type { JourneyRules } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  LEGAL_DAILY_TOLERANCE,
  LEGAL_PUNCH_TOLERANCE,
  MAX_BREAK_SHIFT,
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
  maxDailyJourney: minutesToTime(rules.maxDailyJourney),
  maxContinuousWork: minutesToTime(rules.maxContinuousWork),
  minBreak: minutesToTime(rules.minBreak),
  minRestBetweenJourneys: minutesToTime(rules.minRestBetweenJourneys),
  maxDailyOvertime: minutesToTime(rules.maxDailyOvertime),
  maxBreakShift: String(rules.maxBreakShift),
  maxPaidBreak: String(rules.maxPaidBreak)
})

const isAbove = (value: string | undefined, limit: number): boolean =>
  !!value?.trim() && Number(value) > limit

const ToleranceWarning = () => (
  <Alert role={undefined}>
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
    <FormCard
      title="Regras da jornada"
      description="Os valores começam com os da CLT. Altere-os se a convenção ou o acordo coletivo da empresa prevê outros."
      className="h-fit"
    >
      <CardContent>
        <form
          key={journeyRules.updatedAt.toISOString()}
          ref={formReference}
          id="journey-rules-form"
          className="grid gap-4 sm:grid-cols-2"
          action={formAction}
          noValidate
        >
          <FormField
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
          <div role="status" className="empty:hidden sm:col-span-2">
            {showsToleranceWarning && <ToleranceWarning />}
          </div>
          <FormField
            name="maxLunch"
            type="time"
            label="Pausa máxima"
            description="A página Expedientes avisa quando a pausa passa disso (em horas e minutos, por exemplo 02:00)."
            defaultValue={values.maxLunch}
            error={state.errors?.maxLunch}
          />
          <FormField
            name="maxDailyJourney"
            type="time"
            label="Jornada diária máxima"
            description="A página Expedientes avisa quando a jornada do dia passa disso (em horas e minutos, por exemplo 02:00)."
            defaultValue={values.maxDailyJourney}
            error={state.errors?.maxDailyJourney}
          />
          <FormField
            name="maxContinuousWork"
            type="time"
            label="Tempo máximo sem pausa"
            description="A página Expedientes avisa quando um turno passa disso (em horas e minutos, por exemplo 02:00)."
            defaultValue={values.maxContinuousWork}
            error={state.errors?.maxContinuousWork}
          />
          <FormField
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
            name="minBreak"
            type="time"
            label="Intervalo mínimo"
            description={`O intervalo da jornada acima de 6 horas. A CLT pede 1 hora, e a convenção pode reduzi-lo até ${MIN_BREAK_LIMIT} minutos. O intervalo não concedido é pago com 50% de adicional e aparece à parte no relatório de horas (em horas e minutos, por exemplo 01:00).`}
            defaultValue={values.minBreak}
            error={state.errors?.minBreak}
          />
          <FormField
            name="minRestBetweenJourneys"
            type="time"
            label="Descanso mínimo entre jornadas"
            description="O tempo entre a saída de um dia e a entrada do dia seguinte, 11 horas pela CLT (em horas e minutos, por exemplo 11:00)."
            defaultValue={values.minRestBetweenJourneys}
            error={state.errors?.minRestBetweenJourneys}
          />
          <FormField
            name="maxDailyOvertime"
            type="time"
            label="Horas extras máximas por dia"
            description="O limite de horas extras do dia, 2 horas pela CLT. A página Expedientes avisa quando a jornada da escala passa da jornada diária máxima mais esse limite, e Registros de Ponto, quando as horas extras do dia passam dele (em horas e minutos, por exemplo 02:00)."
            defaultValue={values.maxDailyOvertime}
            error={state.errors?.maxDailyOvertime}
          />
        </form>
      </CardContent>
      <CardFooter>
        <Button
          type="submit"
          form="journey-rules-form"
          className="w-full"
          disabled={pending}
          focusableWhenDisabled
        >
          {pending ? <Loader mode="inline" label="Salvar" /> : 'Salvar'}
        </Button>
      </CardFooter>
    </FormCard>
  )
}
