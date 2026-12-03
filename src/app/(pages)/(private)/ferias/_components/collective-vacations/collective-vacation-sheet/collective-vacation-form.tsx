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

import { FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import type { JustificationType, UserGroup } from '@/infra/database/types'
import { getGroupLabel, sortGroupsByPath } from '@/models/user-group/utils'

import { previewCollectiveVacation, saveCollectiveVacation } from './actions'
import { PlanPreview } from './plan-preview'
import type {
  TCollectiveVacationFormValues,
  TPreviewState,
  TSaveState
} from './types'

// The preview replaces the fields, so what is saved is always what it showed
export const CollectiveVacationForm = ({
  groups,
  types,
  defaultValues,
  onSaved
}: {
  groups: UserGroup[]
  types: JustificationType[]
  defaultValues: TCollectiveVacationFormValues
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const previewReference = useRef<HTMLDivElement>(null)
  const [reviewing, setReviewing] = useState(false)
  // What changed between the preview and the save, such as a new holiday
  const [saveErrors, setSaveErrors] = useState<TSaveState['errors']>()
  const [state, previewAction, previewPending] = useActionState(
    async (
      previousState: TPreviewState,
      formData: FormData
    ): Promise<TPreviewState> => {
      const result = await previewCollectiveVacation(previousState, formData)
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
      const result = await saveCollectiveVacation(previousState, formData)
      if (result.success) {
        toast.success('Férias coletivas salvas com sucesso!')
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
  const plan = reviewing ? state.data : null
  const isPreviewing = !!plan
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
    formReference.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus()
  }, [isPreviewing, errors])

  if (plan) {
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
          <PlanPreview startDate={values.startDate!} plan={plan} />
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button
            variant="outline"
            disabled={savePending}
            onClick={() => setReviewing(false)}
          >
            Voltar
          </Button>
          <form action={saveAction}>
            {Object.entries(values).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <Button type="submit" disabled={savePending} focusableWhenDisabled>
              {savePending ? <Loader mode="inline" label="Salvar" /> : 'Salvar'}
            </Button>
          </form>
        </SheetFooter>
      </>
    )
  }

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={previewAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <Select
          id={`${id}-groupId`}
          name="groupId"
          label="Para"
          description="Um grupo inclui os funcionários dos grupos dentro dele."
          placeholder="Toda a empresa"
          options={[
            { value: null, label: 'Toda a empresa' },
            ...sortGroupsByPath(groups).map((group) => ({
              value: group.id,
              label: getGroupLabel(groups, group.id)
            }))
          ]}
          defaultValue={values.groupId || null}
          error={errors?.groupId}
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
        <Select
          id={`${id}-vacationTypeId`}
          name="vacationTypeId"
          label="Tipo de justificativa das férias"
          placeholder="Selecione o tipo"
          options={typeOptions}
          defaultValue={values.vacationTypeId}
          error={errors?.vacationTypeId}
        />
        <Select
          id={`${id}-leaveTypeId`}
          name="leaveTypeId"
          label="Tipo de justificativa da licença remunerada"
          description="Para quem tem menos dias de férias que as coletivas. Os dias a mais são pagos e não são descontados depois."
          placeholder="Nenhum"
          options={[{ value: null, label: 'Nenhum' }, ...typeOptions]}
          defaultValue={values.leaveTypeId || null}
          error={errors?.leaveTypeId}
        />
      </form>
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
