'use client'

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import {
  type TUsersFilterValues,
  UsersFilter
} from '@/app/components/blocks/users-filter'
import {
  FormField,
  FormTextarea,
  Select
} from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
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
import { showActionError } from '@/app/utils/action-error'
import type {
  JobFunction,
  JustificationType,
  UserGroup
} from '@/infra/database/types'

import { previewBulkJustification, saveBulkJustification } from './actions'
import { BulkJustificationPreview } from './bulk-justification-preview'
import type {
  TBulkJustificationFormValues,
  TBulkJustificationUser,
  TPreviewState,
  TSaveState
} from './types'
import { filterBulkJustificationUsers } from './utils'

const getIds = (users: TBulkJustificationUser[]): string[] =>
  users.map(({ id }) => id)

const getSavedMessage = (saved: number, excluded: number): string => {
  const message =
    saved === 1
      ? 'Justificativa salva para 1 funcionário'
      : `Justificativa salva para ${saved} funcionários`
  if (excluded === 0) return `${message}!`
  return excluded === 1
    ? `${message}, 1 ficou de fora!`
    : `${message}, ${excluded} ficaram de fora!`
}

// The preview replaces the fields, so what is saved is always what it showed
export const BulkJustificationForm = ({
  users,
  positions,
  groups,
  jobFunctions,
  types,
  defaultFilters,
  defaultValues,
  onSaved
}: {
  users: TBulkJustificationUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  types: JustificationType[]
  defaultFilters: TUsersFilterValues
  defaultValues: TBulkJustificationFormValues
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const usersErrorId = `${id}-users-error`
  const timesHintId = `${id}-times-hint`
  const contentReference = useRef<HTMLDivElement>(null)
  const previewReference = useRef<HTMLDivElement>(null)
  const organization = { groups, jobFunctions }
  const [filters, setFilters] = useState(defaultFilters)
  const listed = filterBulkJustificationUsers(users, filters, organization)
  const [selected, setSelected] = useState(() => getIds(listed))
  const [reviewing, setReviewing] = useState(false)
  // The fields the save refused, shown on the form it goes back to
  const [saveErrors, setSaveErrors] = useState<TSaveState['errors']>()
  const [state, previewAction, previewPending] = useActionState(
    async (
      previousState: TPreviewState,
      formData: FormData
    ): Promise<TPreviewState> => {
      const result = await previewBulkJustification(previousState, formData)
      setSaveErrors(undefined)
      // An update after an await leaves the transition of the action, and would render before its state
      if (result.success) startTransition(() => setReviewing(true))
      else if (!result.errors) showActionError(result)
      return result
    },
    {}
  )
  const [, saveAction, savePending] = useActionState(
    async (
      previousState: TSaveState,
      formData: FormData
    ): Promise<TSaveState> => {
      const result = await saveBulkJustification(previousState, formData)
      if (result.success && result.data) {
        toast.success(
          getSavedMessage(result.data.users.length, result.data.excluded.length)
        )
        onSaved()
      } else if (result.errors) {
        setSaveErrors(result.errors)
        setReviewing(false)
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const values = state.values ?? defaultValues
  const preview = reviewing ? state.data : null
  const isPreviewing = !!preview
  const errors = saveErrors ?? state.errors
  const typeOptions = types.map((type) => ({
    value: type.id,
    label: type.name
  }))

  useEffect(() => {
    if (isPreviewing) previewReference.current?.focus()
  }, [isPreviewing])

  useEffect(() => {
    if (isPreviewing || !errors) return
    contentReference.current
      ?.querySelector<HTMLElement>(
        '[aria-invalid="true"], [data-invalid="true"]'
      )
      ?.focus()
  }, [isPreviewing, errors])

  if (preview) {
    return (
      <>
        <div
          ref={previewReference}
          // The long list scrolls by keyboard
          tabIndex={0}
          role="group"
          aria-label="Prévia"
          className="flex flex-col gap-4 overflow-y-auto px-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <BulkJustificationPreview idPrefix={id} preview={preview} />
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button
            variant="outline"
            disabled={savePending}
            focusableWhenDisabled
            onClick={() => setReviewing(false)}
          >
            Voltar
          </Button>
          {preview.users.length > 0 && (
            <form action={saveAction}>
              {Object.entries(values).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              {selected.map((userId) => (
                <input
                  key={userId}
                  type="hidden"
                  name="userIds[]"
                  value={userId}
                />
              ))}
              <Button
                type="submit"
                disabled={savePending}
                focusableWhenDisabled
              >
                {savePending ? (
                  <Loader mode="inline" label="Salvar" />
                ) : (
                  'Salvar'
                )}
              </Button>
            </form>
          )}
        </SheetFooter>
      </>
    )
  }

  // Filtering marks everyone it finds, so only the employees on the screen are ever marked
  const handleFilter = (nextFilters: TUsersFilterValues): void => {
    setFilters(nextFilters)
    setSelected(
      getIds(filterBulkJustificationUsers(users, nextFilters, organization))
    )
  }

  const toggle = (userId: string, checked: boolean): void =>
    setSelected((current) =>
      checked ? [...current, userId] : current.filter((item) => item !== userId)
    )

  return (
    <>
      <div
        ref={contentReference}
        className="flex flex-col gap-6 overflow-y-auto px-4"
      >
        <form
          id={formId}
          action={previewAction}
          noValidate
          className="flex flex-col gap-4"
        >
          <Select
            id={`${id}-typeId`}
            name="typeId"
            label="Tipo"
            placeholder="Selecione o tipo"
            options={typeOptions}
            defaultValue={values.typeId}
            error={errors?.typeId}
          />
          <div className="grid grid-cols-2 gap-x-2">
            <FormField
              id={`${id}-startDate`}
              name="startDate"
              type="date"
              label="Data inicial"
              // Back from the preview, the focused button is gone
              autoFocus={!!state.success && !saveErrors}
              defaultValue={values.startDate}
              error={errors?.startDate}
            />
            <FormField
              id={`${id}-endDate`}
              name="endDate"
              type="date"
              label="Data final"
              defaultValue={values.endDate}
              error={errors?.endDate}
            />
          </div>
          <fieldset
            aria-describedby={timesHintId}
            className="flex flex-col gap-3"
          >
            <legend className="sr-only">Horário</legend>
            <p id={timesHintId} className="text-sm text-muted-foreground">
              Deixe os horários em branco para justificar o dia inteiro. Um
              horário só vale numa justificativa de um único dia.
            </p>
            <div className="grid grid-cols-2 gap-x-2">
              <FormField
                id={`${id}-startTime`}
                name="startTime"
                type="time"
                label="Horário de início"
                defaultValue={values.startTime}
                error={errors?.startTime}
              />
              <FormField
                id={`${id}-endTime`}
                name="endTime"
                type="time"
                label="Horário de fim"
                defaultValue={values.endTime}
                error={errors?.endTime}
              />
            </div>
          </fieldset>
          <FormTextarea
            id={`${id}-note`}
            name="note"
            label="Observação"
            placeholder="O motivo, como o inventário ou a falta de energia"
            defaultValue={values.note}
            error={errors?.note}
          />
          {/* The boxes sit outside this form, since the filter has a form of its own between them, so the employees marked go in hidden inputs */}
          {selected.map((userId) => (
            <input key={userId} type="hidden" name="userIds[]" value={userId} />
          ))}
        </form>
        {/* A fieldset takes no aria-invalid, so it gets the focus and the description of its error itself */}
        <FieldSet
          tabIndex={-1}
          data-invalid={!!errors?.userIds}
          aria-describedby={errors?.userIds ? usersErrorId : undefined}
        >
          <FieldLegend variant="label">Funcionários</FieldLegend>
          <FieldDescription>
            Filtrar marca todos os funcionários encontrados. Desmarque quem não
            recebe a justificativa.
          </FieldDescription>
          <UsersFilter
            idPrefix={`${id}-`}
            onFilter={handleFilter}
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            filters={filters}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Always mounted, so a screen reader also reads the result of a filter that finds no one */}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {listed.length > 0
                ? `${selected.length} de ${listed.length} marcados`
                : 'Nenhum funcionário encontrado com esses filtros'}
            </p>
            {listed.length > 0 && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelected(getIds(listed))}
                >
                  Marcar todos
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelected([])}
                >
                  Desmarcar todos
                </Button>
              </div>
            )}
          </div>
          {listed.length > 0 && (
            <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border p-3">
              {listed.map((user) => (
                <Label key={user.id} className="font-normal">
                  <Checkbox
                    checked={selected.includes(user.id)}
                    onCheckedChange={(checked) => toggle(user.id, checked)}
                  />
                  {user.name}
                </Label>
              ))}
            </div>
          )}
          {errors?.userIds && (
            <FieldError id={usersErrorId}>{errors.userIds}</FieldError>
          )}
        </FieldSet>
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={previewPending}
          focusableWhenDisabled
        >
          {previewPending ? (
            <Loader mode="inline" label="Ver prévia" />
          ) : (
            'Ver prévia'
          )}
        </Button>
      </SheetFooter>
    </>
  )
}
