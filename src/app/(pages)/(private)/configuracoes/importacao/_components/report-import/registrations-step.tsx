'use client'

import { Check } from 'lucide-react'
import { type FormEvent, type ReactNode, useId, useState } from 'react'

import { HolidayForm } from '@/app/components/blocks/holiday-form/holiday-form'
import { JustificationTypeForm } from '@/app/components/blocks/justification-type-form/justification-type-form'
import type { TSavedJustificationType } from '@/app/components/blocks/justification-type-form/types'
import { PunchReasonForm } from '@/app/components/blocks/punch-reason-form/punch-reason-form'
import type { TSavedPunchReason } from '@/app/components/blocks/punch-reason-form/types'
import { Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/app/components/ui/shadcn/dialog'
import { getWeekdayLabel } from '@/app/utils/weekday'
import {
  getHolidayErrorKey,
  getMotiveErrorKey
} from '@/entry/import-resolutions'
import { dayjs } from '@/infra/dayjs'
import type { TJustificationEffect } from '@/models/justification-type/utils'
import {
  PUNCH_TREATMENTS,
  type TPunchTreatment
} from '@/models/punch-reason/utils'
import type {
  TCodeUse,
  TMotiveResolutions,
  TReportMotive,
  TUnresolvedImport
} from '@/models/synchronization/types'

import { StepSection } from './step-section'
import type { TImportErrors, TImportResolutions } from './types'
import { formatCount } from './utils'

const CREATE_CHOICE = 'create'

const MOTIVE_SECTION_TITLES: Record<TPunchTreatment, string> = {
  inclusion: 'Motivos das batidas incluídas',
  disregard: 'Motivos das batidas desconsideradas'
}

type TCreation =
  | { kind: 'type'; code: string }
  | { kind: 'reason'; motive: TReportMotive }
  | { kind: 'holiday'; date: string }

type TOption = { id: string; name: string }

type TTypeOption = TSavedJustificationType

// The report calls a day off on a day of work the same name the schedule gives the weekly rest, and the import
// only asks about the first one (#361)
const isDayOffCode = (code: string): boolean =>
  code.trim().toLowerCase().startsWith('folga')

const EFFECT_TEXTS: Record<TJustificationEffect, string> = {
  deduct: 'Desconta as horas do banco de horas.',
  excuse: 'Não desconta nada.',
  salary: 'Desconta as horas do salário.'
}

const describeCode = (code: string, use: TCodeUse | undefined): string =>
  [
    use &&
      `${formatCount(use.days, 'dia', 'dias')}, como ${new Intl.ListFormat('pt-BR').format(use.examples.map(({ name, date }) => `${name} em ${dayjs(date).format('DD/MM')}`))}.`,
    isDayOffCode(code) &&
      'São folgas em dias de trabalho da escala, não o descanso semanal. Se foram tiradas do banco de horas, escolha Compensação.'
  ]
    .filter(Boolean)
    .join(' ')

const getMotiveChoiceKey = ({ treatment, key }: TReportMotive): string =>
  getMotiveErrorKey(treatment, key)

const toOptions = (
  createLabel: string,
  options: TOption[]
): { value: string; label: string }[] => [
  { value: CREATE_CHOICE, label: createLabel },
  ...options
    .toSorted((first, second) => first.name.localeCompare(second.name))
    .map(({ id, name }) => ({ value: id, label: name }))
]

const formatDate = (date: string): string =>
  `${dayjs(date).format('DD/MM/YYYY')} (${getWeekdayLabel(dayjs(date).day())})`

const getCreationTitle = (creation: TCreation): string => {
  if (creation.kind === 'type') return 'Cadastrar tipo'
  if (creation.kind === 'reason') return 'Cadastrar motivo'
  return 'Cadastrar feriado'
}

const getCreationDescription = (creation: TCreation): string => {
  if (creation.kind === 'type') {
    return `O novo tipo fica escolhido para o código ${creation.code}.`
  }
  if (creation.kind === 'reason') {
    return `O novo motivo fica escolhido para "${creation.motive.motive}".`
  }
  return `O relatório marca ${formatDate(creation.date)} como feriado.`
}

export const RegistrationsStep = ({
  active,
  focusOnActive,
  unresolved,
  errors,
  pending,
  onSubmit,
  onBack
}: {
  active: boolean
  focusOnActive: boolean
  unresolved: TUnresolvedImport
  errors: TImportErrors
  pending: boolean
  onSubmit: (resolutions: TImportResolutions) => void
  onBack: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const { unknownCodes, unknownMotives, unknownHolidays } = unresolved
  const [createdTypes, setCreatedTypes] = useState<TTypeOption[]>([])
  const [createdReasons, setCreatedReasons] = useState<TSavedPunchReason[]>([])
  const [registeredHolidays, setRegisteredHolidays] = useState<string[]>([])
  const [choices, setChoices] = useState<Record<string, string>>({})
  // The select remounts when its default changes, so it only changes after the creation dialog, never on each choice, which would take the focus away
  const [defaultChoices, setDefaultChoices] = useState<Record<string, string>>(
    {}
  )
  // Remounts the select of a choice after the creation dialog, so it shows the created item or the previous choice
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  // Kept after closing, so the dialog keeps its content while it animates out
  const [creation, setCreation] = useState<TCreation | null>(null)
  const [creationOpen, setCreationOpen] = useState(false)
  // The control that opened the creation is replaced while it is open, so the focus goes back by id
  const [returnFocusId, setReturnFocusId] = useState<string | null>(null)
  const submitId = `${id}-submit`
  const getHolidayButtonId = (date: string): string =>
    `${id}-holiday-${unknownHolidays.indexOf(date)}`
  const types: TTypeOption[] = [...unresolved.types, ...createdTypes]
  const describeEffect = (code: string): string | undefined => {
    const effect = types.find(({ id }) => id === choices[code])?.effect
    return effect && EFFECT_TEXTS[effect as TJustificationEffect]
  }
  const typeOptions = toOptions('Cadastrar um novo tipo', types)
  const reasons = [...unresolved.reasons, ...createdReasons]
  const reasonOptions = Object.fromEntries(
    PUNCH_TREATMENTS.map((treatment) => [
      treatment,
      toOptions(
        'Cadastrar um novo motivo',
        reasons.filter((reason) => reason[treatment])
      )
    ])
  ) as Record<TPunchTreatment, { value: string; label: string }[]>

  const openCreation = (create: TCreation, focusId: string): void => {
    setCreation(create)
    setReturnFocusId(focusId)
    setCreationOpen(true)
  }

  const choose = (
    choiceKey: string,
    value: string | null,
    create: TCreation,
    selectId: string
  ): void => {
    if (value === CREATE_CHOICE) {
      openCreation(create, selectId)
      return
    }
    setChoices((current) => ({ ...current, [choiceKey]: value ?? '' }))
  }

  const getChoiceKey = (target: TCreation): string | null => {
    if (target.kind === 'type') return target.code
    if (target.kind === 'reason') return getMotiveChoiceKey(target.motive)
    return null
  }

  const closeCreation = (savedId?: string): void => {
    if (!creation) return
    const choiceKey = getChoiceKey(creation)
    if (choiceKey) {
      const nextChoices = savedId
        ? { ...choices, [choiceKey]: savedId }
        : choices
      setChoices(nextChoices)
      setDefaultChoices(nextChoices)
      setRevisions((current) => ({
        ...current,
        [choiceKey]: (current[choiceKey] ?? 0) + 1
      }))
    }
    setCreationOpen(false)
  }

  const handleHolidaySaved = (date: string): void => {
    const registered = [...registeredHolidays, date]
    const nextDate = unknownHolidays.find(
      (holiday) => !registered.includes(holiday)
    )
    setRegisteredHolidays(registered)
    setReturnFocusId(nextDate ? getHolidayButtonId(nextDate) : submitId)
    closeCreation()
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const motiveResolutions: TMotiveResolutions = {}
    for (const motive of unknownMotives) {
      motiveResolutions[motive.treatment] = {
        ...motiveResolutions[motive.treatment],
        [motive.key]: choices[getMotiveChoiceKey(motive)] ?? ''
      }
    }
    onSubmit({
      resolutions: Object.fromEntries(
        unknownCodes.map((code) => [code, choices[code] ?? ''])
      ),
      motiveResolutions
    })
  }

  return (
    <>
      <StepSection
        title="Cadastros"
        description="Resolva cada item para continuar. As escolhas valem também para as próximas importações."
        active={active}
        focusOnActive={focusOnActive}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onBack}
            >
              Voltar
            </Button>
            <Button
              id={submitId}
              type="submit"
              form={formId}
              disabled={pending}
              focusableWhenDisabled
            >
              <PendingContent pending={pending}>Continuar</PendingContent>
            </Button>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={handleSubmit}
          className="flex max-w-lg flex-col gap-8"
        >
          {unknownHolidays.length > 0 && (
            <section
              aria-labelledby={`${id}-holidays`}
              className="flex flex-col gap-3"
            >
              <h3 id={`${id}-holidays`} className="font-medium">
                Feriados
              </h3>
              <p className="text-sm text-muted-foreground">
                O relatório marca estes dias como feriado. Cadastre cada um.
              </p>
              <ul className="flex flex-col divide-y">
                {unknownHolidays.map((date, index) => (
                  <li
                    key={date}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span>{formatDate(date)}</span>
                    {registeredHolidays.includes(date) ? (
                      <span className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Check aria-hidden="true" className="size-4" />
                        Cadastrado
                      </span>
                    ) : (
                      <Button
                        id={`${id}-holiday-${index}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-invalid={
                          errors[getHolidayErrorKey(date)] !== undefined
                        }
                        aria-describedby={
                          errors[getHolidayErrorKey(date)] === undefined
                            ? undefined
                            : `${id}-holiday-${index}-error`
                        }
                        aria-label={`Cadastrar feriado de ${dayjs(date).format('DD/MM/YYYY')}`}
                        onClick={() =>
                          openCreation(
                            { kind: 'holiday', date },
                            `${id}-holiday-${index}`
                          )
                        }
                      >
                        Cadastrar feriado
                      </Button>
                    )}
                    {errors[getHolidayErrorKey(date)] &&
                      !registeredHolidays.includes(date) && (
                        <p
                          id={`${id}-holiday-${index}-error`}
                          className="w-full text-sm text-destructive"
                        >
                          {errors[getHolidayErrorKey(date)]}
                        </p>
                      )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {unknownCodes.length > 0 && (
            <section
              aria-labelledby={`${id}-codes`}
              className="flex flex-col gap-4"
            >
              <h3 id={`${id}-codes`} className="font-medium">
                Códigos de justificativa
              </h3>
              <p className="text-sm text-muted-foreground">
                Diga o que cada código do relatório significa.
              </p>
              {unknownCodes.map((code, index) => (
                <Select
                  key={`${code}-${revisions[code] ?? 0}`}
                  id={`${id}-code-${index}`}
                  name={`code-${index}`}
                  label={`Código ${code}`}
                  placeholder="Selecione o tipo"
                  description={[
                    describeCode(code, unresolved.codeUses[code]),
                    describeEffect(code)
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  options={typeOptions}
                  defaultValue={defaultChoices[code]}
                  onValueChange={(value) =>
                    choose(
                      code,
                      value,
                      { kind: 'type', code },
                      `${id}-code-${index}`
                    )
                  }
                  error={errors[code]}
                />
              ))}
            </section>
          )}
          {PUNCH_TREATMENTS.map((treatment) => {
            const motives = unknownMotives.filter(
              (motive) => motive.treatment === treatment
            )
            if (motives.length === 0) return null
            return (
              <section
                key={treatment}
                aria-labelledby={`${id}-${treatment}`}
                className="flex flex-col gap-4"
              >
                <h3 id={`${id}-${treatment}`} className="font-medium">
                  {MOTIVE_SECTION_TITLES[treatment]}
                </h3>
                <p className="text-sm text-muted-foreground">
                  Escolha o motivo que corresponde a cada texto do relatório.
                </p>
                {motives.map((motive, index) => {
                  const choiceKey = getMotiveChoiceKey(motive)
                  return (
                    <Select
                      key={`${choiceKey}-${revisions[choiceKey] ?? 0}`}
                      id={`${id}-${treatment}-${index}`}
                      name={`${treatment}-${index}`}
                      label={motive.motive}
                      placeholder="Selecione o motivo"
                      options={reasonOptions[treatment]}
                      defaultValue={defaultChoices[choiceKey]}
                      onValueChange={(value) =>
                        choose(
                          choiceKey,
                          value,
                          { kind: 'reason', motive },
                          `${id}-${treatment}-${index}`
                        )
                      }
                      error={errors[choiceKey]}
                    />
                  )
                })}
              </section>
            )
          })}
        </form>
      </StepSection>
      <Dialog
        open={creationOpen}
        onOpenChange={(isOpen) => !isOpen && closeCreation()}
        onOpenChangeComplete={(isOpen) => !isOpen && setCreation(null)}
      >
        <DialogContent
          className="max-h-[90dvh] grid-rows-[auto_1fr_auto] sm:max-w-md"
          finalFocus={() =>
            returnFocusId
              ? document.querySelector<HTMLElement>(
                  `#${CSS.escape(returnFocusId)}`
                )
              : null
          }
        >
          {creation && (
            <>
              <DialogHeader>
                <DialogTitle>{getCreationTitle(creation)}</DialogTitle>
                <DialogDescription>
                  {getCreationDescription(creation)}
                </DialogDescription>
              </DialogHeader>
              <CreationForm
                creation={creation}
                reasonNames={reasons.map(({ name }) => name)}
                onTypeSaved={(type) => {
                  setCreatedTypes((current) => [...current, type])
                  closeCreation(type.id)
                }}
                onReasonSaved={(reason) => {
                  setCreatedReasons((current) => [...current, reason])
                  closeCreation(reason.id)
                }}
                onHolidaySaved={handleHolidaySaved}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

const renderDialogFooter = (submitButton: ReactNode) => (
  <DialogFooter>
    <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
    {submitButton}
  </DialogFooter>
)

const CreationForm = ({
  creation,
  reasonNames,
  onTypeSaved,
  onReasonSaved,
  onHolidaySaved
}: {
  creation: TCreation
  reasonNames: string[]
  onTypeSaved: (type: TTypeOption) => void
  onReasonSaved: (reason: TSavedPunchReason) => void
  onHolidaySaved: (date: string) => void
}) => {
  if (creation.kind === 'type') {
    return (
      <JustificationTypeForm
        defaultValues={{ name: creation.code }}
        onSaved={onTypeSaved}
        className="-mx-4 px-4"
        renderFooter={renderDialogFooter}
      />
    )
  }
  if (creation.kind === 'reason') {
    const { motive, treatment } = creation.motive
    return (
      <PunchReasonForm
        defaultValues={{ name: motive, [treatment]: 'true' }}
        otherNames={reasonNames}
        onSaved={onReasonSaved}
        className="-mx-4 px-4"
        renderFooter={renderDialogFooter}
      />
    )
  }
  return (
    <HolidayForm
      year={dayjs(creation.date).year()}
      splitsFromYear={false}
      defaultValues={{ date: creation.date, recurrence: 'once' }}
      onSaved={() => onHolidaySaved(creation.date)}
      className="-mx-4 px-4"
      renderFooter={renderDialogFooter}
    />
  )
}
