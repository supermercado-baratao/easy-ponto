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

import { BulkPreview } from '@/app/components/blocks/bulk-preview'
import { TimesFields } from '@/app/components/blocks/times-fields'
import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { useUsersPicker } from '@/app/components/blocks/users-picker/use-users-picker'
import { UsersPicker } from '@/app/components/blocks/users-picker/users-picker'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import {
  DAY_CHOICE_DESCRIPTIONS,
  DAY_CHOICE_LABELS
} from '@/app/utils/day-choice'
import type { TSheetUser } from '@/app/utils/sheet-users'
import { formatPairs } from '@/app/utils/shift-pair'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import {
  SHIFT_ADJUSTMENT_KINDS,
  type TShiftAdjustmentKind
} from '@/models/shift-assignment/utils'

import { previewBulkAdjustment, saveBulkAdjustment } from './actions'
import type {
  TBulkAdjustmentFormValues,
  TPreviewState,
  TSaveState
} from './types'
import { getExclusionLabel, getSavedMessage } from './utils'

const findKind = (
  value: string | null | undefined
): TShiftAdjustmentKind | undefined =>
  SHIFT_ADJUSTMENT_KINDS.find((kind) => kind === value)

// The preview replaces the fields, so what is saved is always what it showed
export const BulkAdjustmentForm = ({
  users,
  positions,
  groups,
  jobFunctions,
  defaultFilters,
  defaultValues = { kind: 'work' },
  defaultSelected,
  onSaved
}: {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  defaultFilters: TUsersFilterValues
  defaultValues?: TBulkAdjustmentFormValues
  defaultSelected?: string[]
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const contentReference = useRef<HTMLDivElement>(null)
  const previewReference = useRef<HTMLDivElement>(null)
  const picker = useUsersPicker({
    users,
    groups,
    jobFunctions,
    defaultFilters,
    defaultSelected
  })
  const { selected } = picker
  const [kind, setKind] = useState<TShiftAdjustmentKind>(
    findKind(defaultValues.kind) ?? 'work'
  )
  const [reviewing, setReviewing] = useState(false)
  // The fields the save refused, shown on the form it goes back to
  const [saveErrors, setSaveErrors] = useState<TSaveState['errors']>()
  const [state, previewAction, previewPending] = useActionState(
    async (
      previousState: TPreviewState,
      formData: FormData
    ): Promise<TPreviewState> => {
      const result = await previewBulkAdjustment(previousState, formData)
      setSaveErrors(undefined)
      // An update after an await leaves the transition of the action, and would render before its state
      if (result.success) {
        startTransition(() => {
          setReviewing(true)
          setKind(findKind(result.values?.kind) ?? 'work')
        })
      } else if (!result.errors) {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const [, saveAction, savePending] = useActionState(
    async (
      previousState: TSaveState,
      formData: FormData
    ): Promise<TSaveState> => {
      const result = await saveBulkAdjustment(previousState, formData)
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
          <BulkPreview
            idPrefix={id}
            summary={{ one: 'recebe o ajuste', many: 'recebem o ajuste' }}
            includedTitle="Recebem o ajuste"
            users={preview.users.map(({ id, name, pairs }) => ({
              id,
              name,
              detail: formatPairs(pairs) || undefined
            }))}
            excluded={preview.excluded.map((exclusion) => ({
              user: exclusion.user,
              label: getExclusionLabel(exclusion)
            }))}
          />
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
              {/* The marks may have changed while the preview loaded, so the employees come from it (#322) */}
              {[
                ...preview.users,
                ...preview.excluded.map(({ user }) => user)
              ].map((user) => (
                <input
                  key={user.id}
                  type="hidden"
                  name="userIds[]"
                  value={user.id}
                />
              ))}
              <Button
                type="submit"
                disabled={savePending}
                focusableWhenDisabled
              >
                <PendingContent pending={savePending}>Salvar</PendingContent>
              </Button>
            </form>
          )}
        </SheetFooter>
      </>
    )
  }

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
          <FormField
            id={`${id}-date`}
            name="date"
            type="date"
            label="Data"
            // Back from the preview, the focused button is gone
            autoFocus={!!state.success && !saveErrors}
            defaultValue={values.date}
            error={errors?.date}
          />
          <Select
            id={`${id}-kind`}
            name="kind"
            label="Ajuste"
            placeholder="Selecione o ajuste"
            options={SHIFT_ADJUSTMENT_KINDS.map((value) => ({
              value,
              label: DAY_CHOICE_LABELS[value]
            }))}
            defaultValue={values.kind}
            onValueChange={(value) => {
              const nextKind = findKind(value)
              if (nextKind) setKind(nextKind)
            }}
            description={DAY_CHOICE_DESCRIPTIONS[kind]}
            error={errors?.kind}
          />
          {kind === 'custom' && (
            <TimesFields id={id} values={values} errors={errors} />
          )}
          {selected.map((userId) => (
            <input key={userId} type="hidden" name="userIds[]" value={userId} />
          ))}
        </form>
        <UsersPicker
          id={id}
          picker={picker}
          description="Filtrar marca todos os funcionários encontrados. Desmarque quem não recebe o ajuste."
          positions={positions}
          groups={groups}
          jobFunctions={jobFunctions}
          error={errors?.userIds}
        />
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={previewPending}
          focusableWhenDisabled
        >
          <PendingContent pending={previewPending}>Ver prévia</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
