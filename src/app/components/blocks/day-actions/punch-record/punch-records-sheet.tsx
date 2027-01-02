'use client'

import { cn } from 'cn'
import {
  type RefObject,
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import { MissingRecord } from '@/app/components/blocks/missing-record'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Badge } from '@/app/components/ui/shadcn/badge'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { getCreateHref } from '@/app/utils/create-link'
import {
  getPunchRecordEventAuthor,
  getPunchRecordEventDescription,
  getPunchRecordOriginLabel,
  getPunchRecordTime
} from '@/app/utils/punch-record'
import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  isSameReasonName,
  type TPunchTreatment
} from '@/models/punch-reason/utils'
import type { TPunchRecordHistoryEvent } from '@/models/punch-record/types'
import { isDisregarded, isIncluded } from '@/models/punch-record/utils'

import {
  disregardPunchRecord,
  removePunchRecord,
  restorePunchRecord,
  savePunchRecord
} from './actions'
import type {
  TDisregardFormState,
  TPunchReasonOption,
  TPunchRecordActionState,
  TPunchRecordFormState,
  TPunchRecordFormValues
} from './types'

const DATE_FORMAT = 'YYYY-MM-DD'

const focusInvalidField = (form: HTMLFormElement | null): void => {
  form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

const toReasonOptions = (
  reasons: TPunchReasonOption[],
  treatment: TPunchTreatment
): { value: string; label: string }[] =>
  reasons
    .filter((reason) => reason[treatment])
    .map(({ id, name }) => ({ value: id, label: name }))

// The punch keeps the reason's text, so a punch treated before the list had it shows its own
const findReasonId = (
  reasons: TPunchReasonOption[],
  treatment: TPunchTreatment,
  text: string | null
): string =>
  reasons.find(
    (reason) =>
      reason[treatment] && text !== null && isSameReasonName(reason.name, text)
  )?.id ?? ''

const NoReasons = ({ treatment }: { treatment: TPunchTreatment }) => (
  <MissingRecord
    message={
      treatment === 'inclusion'
        ? 'Nenhum motivo para incluir batidas.'
        : 'Nenhum motivo para desconsiderar batidas.'
    }
    linkLabel="Cadastrar motivo"
    href={getCreateHref('/motivos-de-batida')}
  />
)

const PunchRecordForm = ({
  userId,
  reasons,
  currentReason,
  defaultValues,
  onSaved,
  onCancel
}: {
  userId: string
  reasons: TPunchReasonOption[]
  currentReason: string | null
  defaultValues: TPunchRecordFormValues
  onSaved: () => void
  onCancel?: () => void
}) => {
  const initialState: TPunchRecordFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TPunchRecordFormState,
      formData: FormData
    ): Promise<TPunchRecordFormState> => {
      const result = await savePunchRecord(previousState, formData)
      // The time saved lets the person notice a mistyped one (#361)
      if (result.success) {
        toast.success(
          `Batida das ${String(formData.get('time'))} ${formData.has('id') ? 'salva' : 'incluída'}.`
        )
      }
      return result
    },
    initialState
  )
  const values = state.values ?? defaultValues
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const title = values.id ? 'Editar batida incluída' : 'Incluir batida'
  const reasonOptions = toReasonOptions(reasons, 'inclusion')

  useEffect(() => {
    if (pending) return
    if (state.success) {
      onSaved()
      return
    }
    if (state.errors) {
      focusInvalidField(formReference.current)
      return
    }
    showActionError(state)
  }, [pending, state, onSaved])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-md border p-4"
    >
      <h3 id={`${id}-title`} className="font-medium">
        {title}
      </h3>
      <input type="hidden" name="userId" value={userId} />
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid grid-cols-2 gap-x-2">
        <FormField
          id={`${id}-date`}
          name="date"
          type="date"
          label="Data"
          defaultValue={values.date}
          error={state.errors?.date}
          // Editing loads the punch into this form, so the focus follows it there
          autoFocus={!!defaultValues.id}
        />
        <FormField
          id={`${id}-time`}
          name="time"
          type="time"
          label="Horário"
          defaultValue={values.time}
          error={state.errors?.time}
        />
      </div>
      {reasonOptions.length > 0 ? (
        <Select
          id={`${id}-reason`}
          name="reasonId"
          label="Motivo"
          placeholder="Selecione o motivo"
          options={reasonOptions}
          defaultValue={values.reasonId}
          description={
            currentReason && !values.reasonId
              ? `Motivo atual: ${currentReason}`
              : undefined
          }
          error={state.errors?.reasonId}
        />
      ) : (
        <NoReasons treatment="inclusion" />
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button
          type="submit"
          // Without a reason the action can only refuse, and the error has no field to show on
          disabled={pending || reasonOptions.length === 0}
          focusableWhenDisabled={pending}
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </div>
    </form>
  )
}

const DisregardForm = ({
  record,
  reasons,
  onCancel,
  onDone
}: {
  record: PunchRecord
  reasons: TPunchReasonOption[]
  onCancel: () => void
  onDone: () => void
}) => {
  const initialState: TDisregardFormState = {}
  const [state, formAction, pending] = useActionState(
    disregardPunchRecord,
    initialState
  )
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const reasonOptions = toReasonOptions(reasons, 'disregard')
  const label = `Motivo para desconsiderar a batida das ${getPunchRecordTime(record)}`

  // The step replaces the button that opened it, so its first control takes the focus
  useEffect(() => {
    formReference.current?.querySelector<HTMLElement>('button, a')?.focus()
  }, [])

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Batida desconsiderada!')
      onDone()
      return
    }
    if (state.errors) {
      focusInvalidField(formReference.current)
      return
    }
    showActionError(state)
  }, [pending, state, onDone])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="id" value={record.id} />
      {reasonOptions.length > 0 ? (
        <Select
          id={`${id}-reason`}
          name="reasonId"
          label={label}
          placeholder="Selecione o motivo"
          options={reasonOptions}
          defaultValue={state.values?.reasonId}
          error={state.errors?.reasonId}
        />
      ) : (
        <NoReasons treatment="disregard" />
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="destructive"
          size="sm"
          disabled={pending || reasonOptions.length === 0}
          focusableWhenDisabled={pending}
        >
          <PendingContent pending={pending}>Desconsiderar</PendingContent>
        </Button>
      </div>
    </form>
  )
}

const RecordActionButton = ({
  record,
  action,
  label,
  accessibleName,
  successMessage,
  onDone,
  variant = 'outline'
}: {
  onDone: () => void
  record: PunchRecord
  action: (
    state: TPunchRecordActionState,
    formData: FormData
  ) => Promise<TPunchRecordActionState>
  label: string
  accessibleName: string
  successMessage: string
  variant?: 'outline' | 'destructive'
}) => {
  const initialState: TPunchRecordActionState = {}
  const [, formAction, pending] = useActionState(
    async (
      previousState: TPunchRecordActionState,
      formData: FormData
    ): Promise<TPunchRecordActionState> => {
      const result = await action(previousState, formData)
      if (result.success) {
        toast.success(successMessage)
        onDone()
      } else {
        showActionError(result)
      }
      return result
    },
    initialState
  )

  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={record.id} />
      <Button
        type="submit"
        variant={variant}
        size="sm"
        disabled={pending}
        focusableWhenDisabled
        aria-label={accessibleName}
      >
        <PendingContent pending={pending}>{label}</PendingContent>
      </Button>
    </form>
  )
}

// The buttons of a step replace each other, so the focus moves to the one that takes the place of the clicked one
const useStepFocus = (
  step: boolean,
  outOfStep: RefObject<HTMLButtonElement | null>,
  inStep?: RefObject<HTMLButtonElement | null>
): void => {
  const changed = useRef(false)
  useEffect(() => {
    if (!changed.current) {
      changed.current = true
      return
    }
    ;(step ? inStep : outOfStep)?.current?.focus()
  }, [step, inStep, outOfStep])
}

const PunchRecordItem = ({
  record,
  date,
  reasons,
  onEdit,
  onDone
}: {
  record: PunchRecord
  date: string
  reasons: TPunchReasonOption[]
  onEdit: (record: PunchRecord) => void
  // The item changes or leaves after an action, so the focus goes back to the list
  onDone: () => void
}) => {
  const [disregarding, setDisregarding] = useState(false)
  const [removing, setRemoving] = useState(false)
  const disregardReference = useRef<HTMLButtonElement>(null)
  const removeReference = useRef<HTMLButtonElement>(null)
  const cancelRemovalReference = useRef<HTMLButtonElement>(null)
  useStepFocus(removing, removeReference, cancelRemovalReference)
  // The reason field of the step takes the focus on its own
  useStepFocus(disregarding, disregardReference)
  const disregarded = isDisregarded(record)
  const included = isIncluded(record)
  const punchDate = dayjs(record.datetime).format(DATE_FORMAT)
  const reason = disregarded ? record.disregardReason : record.reason

  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'font-mono tabular-nums',
                disregarded && 'text-muted-foreground line-through'
              )}
            >
              {getPunchRecordTime(record)}
              {punchDate !== date &&
                ` (${dayjs(record.datetime).format('DD/MM')})`}
            </span>
            <Badge variant={disregarded ? 'destructive' : 'secondary'}>
              {getPunchRecordOriginLabel(record)}
            </Badge>
          </div>
          {reason && <p className="text-sm text-muted-foreground">{reason}</p>}
        </div>
        <div className="flex gap-2">
          {disregarded && (
            <RecordActionButton
              record={record}
              action={restorePunchRecord}
              label="Restaurar"
              accessibleName={`Restaurar a batida das ${getPunchRecordTime(record)}`}
              successMessage="Batida restaurada!"
              onDone={onDone}
            />
          )}
          {!disregarded && !included && !disregarding && (
            <Button
              ref={disregardReference}
              variant="outline"
              size="sm"
              aria-label={`Desconsiderar a batida das ${getPunchRecordTime(record)}`}
              onClick={() => setDisregarding(true)}
            >
              Desconsiderar
            </Button>
          )}
          {included && !removing && (
            <>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Editar a batida das ${getPunchRecordTime(record)}`}
                onClick={() => onEdit(record)}
              >
                Editar
              </Button>
              <Button
                ref={removeReference}
                variant="outline"
                size="sm"
                aria-label={`Remover a batida das ${getPunchRecordTime(record)}`}
                onClick={() => setRemoving(true)}
              >
                Remover
              </Button>
            </>
          )}
          {included && removing && (
            <>
              <Button
                ref={cancelRemovalReference}
                variant="outline"
                size="sm"
                onClick={() => setRemoving(false)}
              >
                Cancelar
              </Button>
              <RecordActionButton
                record={record}
                action={removePunchRecord}
                label="Confirmar remoção"
                accessibleName={`Confirmar remoção da batida das ${getPunchRecordTime(record)}`}
                successMessage="Batida removida!"
                variant="destructive"
                onDone={onDone}
              />
            </>
          )}
        </div>
      </div>
      {disregarding && (
        <DisregardForm
          record={record}
          reasons={reasons}
          onCancel={() => setDisregarding(false)}
          onDone={() => {
            setDisregarding(false)
            onDone()
          }}
        />
      )}
    </li>
  )
}

const PunchRecordHistory = ({
  date,
  history
}: {
  date: string
  history: TPunchRecordHistoryEvent[]
}) => {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h3 id={titleId} className="font-medium">
        Histórico
      </h3>
      {history.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {history.map((event) => (
            <li key={event.id} className="flex flex-col gap-0.5 text-sm">
              <p>{getPunchRecordEventDescription(event, date)}</p>
              <p className="text-muted-foreground">
                {getPunchRecordEventAuthor(event)}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhum tratamento registrado nesse dia.
        </p>
      )}
    </section>
  )
}

const toFormValues = (
  record: PunchRecord,
  reasons: TPunchReasonOption[]
): TPunchRecordFormValues => ({
  id: record.id,
  date: dayjs(record.datetime).format(DATE_FORMAT),
  time: getPunchRecordTime(record),
  reasonId: findReasonId(reasons, 'inclusion', record.reason)
})

export const PunchRecordsSheet = ({
  open,
  onOpenChange,
  userId,
  userName,
  date,
  records,
  reasons,
  history,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  userName: string
  date: string
  records: PunchRecord[]
  reasons: TPunchReasonOption[]
  history: TPunchRecordHistoryEvent[]
  finalFocus: () => HTMLElement | null
}) => {
  const [editing, setEditing] = useState<PunchRecord | null>(null)
  const [formKey, setFormKey] = useState(0)
  const listTitleId = useId()
  const listTitleReference = useRef<HTMLHeadingElement>(null)
  const focusList = useCallback(
    (): void => listTitleReference.current?.focus(),
    []
  )
  const sortedRecords = records.toSorted(
    (a, b) => a.datetime.getTime() - b.datetime.getTime()
  )
  const handleSaved = useCallback((): void => {
    setEditing(null)
    setFormKey((key) => key + 1)
    focusList()
  }, [focusList])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        finalFocus={finalFocus}
      >
        <SheetHeader>
          <SheetTitle>{`Batidas de ${dayjs(date).format('DD/MM/YYYY')}`}</SheetTitle>
          <SheetDescription>{userName}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
          <h3
            ref={listTitleReference}
            id={listTitleId}
            tabIndex={-1}
            className="font-medium outline-none"
          >
            Batidas do dia
          </h3>
          {sortedRecords.length > 0 ? (
            <ul aria-labelledby={listTitleId} className="divide-y">
              {sortedRecords.map((record) => (
                <PunchRecordItem
                  key={record.id}
                  record={record}
                  date={date}
                  reasons={reasons}
                  onEdit={(record) => {
                    setEditing(record)
                    setFormKey((key) => key + 1)
                  }}
                  onDone={focusList}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhuma batida nesse dia.
            </p>
          )}
          <PunchRecordForm
            key={formKey}
            userId={userId}
            reasons={reasons}
            currentReason={editing?.reason ?? null}
            defaultValues={
              editing
                ? toFormValues(editing, reasons)
                : { date, time: '', reasonId: '' }
            }
            onSaved={handleSaved}
            onCancel={editing ? handleSaved : undefined}
          />
          <PunchRecordHistory date={date} history={history} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
