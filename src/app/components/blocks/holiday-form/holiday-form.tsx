'use client'

import { cn } from 'cn'
import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { showActionError } from '@/app/utils/action-error'
import {
  HOLIDAY_SCHEDULE_LABELS,
  RECURRENCE_LABELS,
  SCOPE_LABELS
} from '@/app/utils/holiday'
import { MAX_YEAR, MIN_YEAR } from '@/constants/year'
import { dayjs } from '@/infra/dayjs'
import {
  COMPANY_SCHEDULE,
  getEasterOffset,
  getHolidayDateInYear,
  HOLIDAY_RECURRENCES,
  HOLIDAY_SCOPES,
  MAX_EASTER_OFFSET,
  MIN_EASTER_OFFSET
} from '@/models/holiday/utils'
import {
  HOLIDAY_SCHEDULES,
  type THolidaySchedule
} from '@/models/journey-regime/utils'

import { save } from './actions'
import type { THolidayFormState, THolidayFormValues } from './types'

const SCOPE_OPTIONS = HOLIDAY_SCOPES.map((scope) => ({
  value: scope,
  label: SCOPE_LABELS[scope]
}))

const RECURRENCE_OPTIONS = HOLIDAY_RECURRENCES.map((recurrence) => ({
  value: recurrence,
  label: RECURRENCE_LABELS[recurrence]
}))

const getScheduleOptions = (
  companySchedule?: THolidaySchedule
): { value: string; label: string }[] => [
  {
    value: COMPANY_SCHEDULE,
    label: companySchedule
      ? `Regra da empresa (${HOLIDAY_SCHEDULE_LABELS[companySchedule]})`
      : 'Regra da empresa'
  },
  ...HOLIDAY_SCHEDULES.map((schedule) => ({
    value: schedule,
    label: HOLIDAY_SCHEDULE_LABELS[schedule]
  }))
]

const EASTER_SIDE_OPTIONS = [
  { value: 'before', label: 'Antes da Páscoa' },
  { value: 'after', label: 'Depois da Páscoa' }
]

const getEasterPreview = (
  days: string,
  side: string,
  year: number
): string | undefined => {
  const offset = Number(days) * (side === 'before' ? -1 : 1)
  if (
    days === '' ||
    !Number.isSafeInteger(offset) ||
    offset < MIN_EASTER_OFFSET ||
    offset > MAX_EASTER_OFFSET
  )
    return undefined
  const date = getHolidayDateInYear(
    {
      recurrence: 'easter',
      date: null,
      easterOffset: offset,
      firstYear: null,
      lastYear: null
    },
    year
  )
  return date ? `Em ${year}: ${dayjs(date).format('DD/MM/YYYY')}` : undefined
}

export const HolidayForm = ({
  year,
  splitsFromYear,
  companySchedule,
  defaultValues,
  onSaved,
  renderFooter,
  className
}: {
  year: number
  splitsFromYear: boolean
  // Known only for a saved holiday, whose date says the rule in effect
  companySchedule?: THolidaySchedule
  defaultValues: THolidayFormValues
  onSaved: () => void
  renderFooter: (submitButton: ReactNode) => ReactNode
  className?: string
}) => {
  const initialState: THolidayFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: THolidayFormState,
      formData: FormData
    ): Promise<THolidayFormState> => {
      const result = await save(previousState, formData)
      // Not in the effect below: a change from a year on replaces the row, and this form leaves with it before the
      // effect runs (#361)
      if (result.success) toast.success('Feriado salvo com sucesso!')
      return result
    },
    initialState
  )
  const values = state.values ?? defaultValues
  const [recurrence, setRecurrence] = useState(values.recurrence ?? 'once')
  const [fromYear, setFromYear] = useState(values.fromYear ?? String(year))
  const [date, setDate] = useState(values.date ?? '')
  const [easterDays, setEasterDays] = useState(values.easterDays ?? '')
  const [filledEasterDays, setFilledEasterDays] = useState<string>()
  const [easterSide, setEasterSide] = useState(values.easterSide ?? 'after')
  const [optional, setOptional] = useState(values.optional === 'true')
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const repeats = recurrence !== 'once'
  const appliesFromYear = splitsFromYear && fromYear !== 'all'
  const easterPreview = getEasterPreview(easterDays, easterSide, year)

  const changeRecurrence = (value: string | null): void => {
    if (!value) return
    setRecurrence(value)
    // Base UI also calls this when the selected item is picked again, so only a change into easter fills
    if (value !== 'easter' || recurrence === 'easter' || !date) return
    const typed = easterDays !== '' && easterDays !== filledEasterDays
    if (typed) return
    const offset = getEasterOffset(date)
    const days = offset === undefined ? '' : String(Math.abs(offset))
    setEasterDays(days)
    setFilledEasterDays(days)
    if (offset !== undefined) setEasterSide(offset < 0 ? 'before' : 'after')
  }

  useEffect(() => {
    if (pending) return

    if (state.success) {
      onSaved()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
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
        className={cn('flex flex-col gap-4 overflow-y-auto', className)}
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        {splitsFromYear && (
          <Select
            id={`${id}-from-year`}
            name="fromYear"
            label="Aplicar a mudança"
            placeholder="Selecione quando aplicar"
            options={[
              { value: String(year), label: `A partir de ${year}` },
              { value: 'all', label: 'Em todos os anos' }
            ]}
            // The select mounts again when its default changes, so only the returned choice is its default
            defaultValue={values.fromYear ?? String(year)}
            onValueChange={(value) => value && setFromYear(value)}
            description={
              appliesFromYear
                ? `Os anos antes de ${year} continuam com o cadastro atual.`
                : 'Corrige o cadastro em todos os anos, inclusive os que já passaram.'
            }
          />
        )}
        <FormField
          id={`${id}-name`}
          name="name"
          label="Nome"
          defaultValue={values.name}
          error={state.errors?.name}
        />
        <Select
          id={`${id}-scope`}
          name="scope"
          label="Abrangência"
          placeholder="Selecione a abrangência"
          options={SCOPE_OPTIONS}
          defaultValue={values.scope}
          error={state.errors?.scope}
        />
        <div className="grid gap-3">
          <Label className="font-normal">
            <Checkbox
              // React resets the form after the action, so the box mounts again with the typed value
              key={values.optional}
              name="optional"
              value="true"
              uncheckedValue="false"
              defaultChecked={values.optional === 'true'}
              onCheckedChange={setOptional}
              aria-describedby={`${id}-optional-description`}
            />
            Ponto facultativo
          </Label>
          <p
            id={`${id}-optional-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            Não conta como feriado: o dia segue a escala.
          </p>
        </div>
        {!optional && (
          <>
            <Select
              id={`${id}-schedule`}
              name="schedule"
              label="Escala no feriado"
              placeholder="Selecione quem trabalha"
              options={getScheduleOptions(companySchedule)}
              defaultValue={values.schedule ?? COMPANY_SCHEDULE}
              description="A regra da empresa é a do regime de jornada. Com Folga, só trabalha quem for escalado para o feriado."
              error={state.errors?.schedule}
            />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">
                Horário de funcionamento (opcional)
              </legend>
              <div className="grid grid-cols-2 items-start gap-4">
                <FormField
                  id={`${id}-opens-at`}
                  name="opensAt"
                  type="time"
                  label="Abre às"
                  defaultValue={values.opensAt}
                  error={state.errors?.opensAt}
                />
                <FormField
                  id={`${id}-closes-at`}
                  name="closesAt"
                  type="time"
                  label="Fecha às"
                  defaultValue={values.closesAt}
                  error={state.errors?.closesAt}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                Preenche o horário ao escalar os funcionários.
              </p>
            </fieldset>
          </>
        )}
        <Select
          id={`${id}-recurrence`}
          name="recurrence"
          label="Repetição"
          placeholder="Selecione a repetição"
          options={RECURRENCE_OPTIONS}
          defaultValue={values.recurrence ?? 'once'}
          onValueChange={changeRecurrence}
          error={state.errors?.recurrence}
        />
        {recurrence === 'easter' ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Data em relação à Páscoa</legend>
            <div className="grid grid-cols-2 items-start gap-4">
              <FormField
                id={`${id}-easter-days`}
                name="easterDays"
                type="number"
                min={0}
                max={MAX_EASTER_OFFSET}
                inputMode="numeric"
                label="Dias"
                value={easterDays}
                onChange={(event) => setEasterDays(event.target.value)}
                error={state.errors?.easterDays}
              />
              <Select
                id={`${id}-easter-side`}
                name="easterSide"
                label="Antes ou depois"
                placeholder="Selecione"
                options={EASTER_SIDE_OPTIONS}
                defaultValue={easterSide}
                resetKey={values.easterSide ?? 'after'}
                onValueChange={(value) => value && setEasterSide(value)}
                error={state.errors?.easterSide}
              />
            </div>
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {easterPreview}
            </p>
          </fieldset>
        ) : (
          <FormField
            id={`${id}-date`}
            name="date"
            type="date"
            label="Data"
            defaultValue={date}
            onChange={(event) => setDate(event.target.value)}
            description={
              recurrence === 'yearly'
                ? 'Só o dia e o mês valem para os outros anos.'
                : undefined
            }
            error={state.errors?.date}
          />
        )}
        {repeats && (
          <div className="grid grid-cols-2 items-start gap-4">
            {appliesFromYear ? (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Primeiro ano</span>
                <span className="text-sm">{year}</span>
                <p className="-mt-1 text-sm text-muted-foreground">
                  O ano da mudança.
                </p>
                <input type="hidden" name="firstYear" value={year} />
              </div>
            ) : (
              <FormField
                id={`${id}-first-year`}
                name="firstYear"
                type="number"
                min={MIN_YEAR}
                max={MAX_YEAR}
                inputMode="numeric"
                label="Primeiro ano"
                defaultValue={values.firstYear}
                description="Em branco: desde sempre."
                error={state.errors?.firstYear}
              />
            )}
            <FormField
              id={`${id}-last-year`}
              name="lastYear"
              type="number"
              min={MIN_YEAR}
              max={MAX_YEAR}
              inputMode="numeric"
              label="Último ano"
              defaultValue={values.lastYear}
              description="Em branco: sem fim."
              error={state.errors?.lastYear}
            />
          </div>
        )}
      </form>
      {renderFooter(
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      )}
    </>
  )
}
