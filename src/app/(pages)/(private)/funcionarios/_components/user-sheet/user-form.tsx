'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { DISMISSAL_REASON_LABELS } from '@/app/utils/dismissal'
import { STATUS_LABELS } from '@/app/utils/user-status'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { findPayrollFunction } from '@/models/job-function/utils'
import {
  DISMISSAL_REASONS,
  USER_SEXES,
  USER_STATUSES
} from '@/models/user/utils'

import { save } from './actions'
import { GroupsField, JobFunctionsField } from './organization-fields'
import type { TUserFormState, TUserFormValues } from './types'
import { SEX_LABELS } from './utils'

const STATUS_OPTIONS = USER_STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABELS[status]
}))

const DISMISSAL_REASON_OPTIONS = DISMISSAL_REASONS.map((reason) => ({
  value: reason,
  label: DISMISSAL_REASON_LABELS[reason]
}))

const SEX_OPTIONS = [
  { value: null, label: 'Não informado' },
  ...USER_SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))
]

export const UserForm = ({
  groups,
  jobFunctions,
  defaultValues,
  onSaved
}: {
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  defaultValues: TUserFormValues
  onSaved: () => void
}) => {
  const initialState: TUserFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const [position, setPosition] = useState(values.position ?? '')
  const [status, setStatus] = useState(values.status)
  // The status Select remounts with the values the action returns, so the date field follows it
  const [returnedStatus, setReturnedStatus] = useState(values.status)
  if (values.status !== returnedStatus) {
    setReturnedStatus(values.status)
    setStatus(values.status)
  }
  const [dismissalDate, setDismissalDate] = useState(values.dismissalDate)
  // A dismissal without a date keeps no reason, so the reason field waits for the date
  const [returnedDismissalDate, setReturnedDismissalDate] = useState(
    values.dismissalDate
  )
  if (values.dismissalDate !== returnedDismissalDate) {
    setReturnedDismissalDate(values.dismissalDate)
    setDismissalDate(values.dismissalDate)
  }
  // The payroll position already stands for its function, with the checkbox below it
  const payrollFunction = findPayrollFunction(jobFunctions, position)
  const otherFunctions = jobFunctions.filter(
    ({ id: jobFunctionId }) => jobFunctionId !== payrollFunction?.id
  )

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Funcionário salvo com sucesso!')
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
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        <input type="hidden" name="id" value={values.id} />
        <Select
          id={`${id}-status`}
          name="status"
          label="Situação"
          placeholder="Selecione a situação"
          options={STATUS_OPTIONS}
          defaultValue={values.status}
          onValueChange={(value) => {
            if (value) setStatus(value)
          }}
          error={state.errors?.status}
        />
        {status === 'dismissed' && (
          <FormField
            id={`${id}-dismissal-date`}
            name="dismissalDate"
            type="date"
            label="Data do desligamento"
            description="O saldo do banco de horas é fechado nessa data: o positivo é pago como hora extra."
            defaultValue={values.dismissalDate}
            onChange={(event) => setDismissalDate(event.target.value)}
            error={state.errors?.dismissalDate}
          />
        )}
        {status === 'dismissed' && dismissalDate && (
          <Select
            id={`${id}-dismissal-reason`}
            name="dismissalReason"
            label="Motivo do desligamento"
            placeholder="Selecione o motivo"
            options={DISMISSAL_REASON_OPTIONS}
            defaultValue={values.dismissalReason || undefined}
            description="O regime de jornada diz, por motivo, se o saldo negativo do banco de horas é zerado ou descontado na rescisão."
            error={state.errors?.dismissalReason}
          />
        )}
        <Select
          id={`${id}-sex`}
          name="sex"
          label="Sexo"
          placeholder="Selecione o sexo"
          options={SEX_OPTIONS}
          defaultValue={values.sex || null}
          description="As funcionárias têm o domingo de descanso no intervalo das mulheres do regime de jornada."
          error={state.errors?.sex}
        />
        <FormField
          id={`${id}-position`}
          name="position"
          label="Cargo na folha"
          description="O cargo da folha de pagamento, que os documentos legais mostram."
          defaultValue={values.position}
          onChange={(event) => setPosition(event.target.value)}
          error={state.errors?.position}
        />
        <Label className="-mt-1 font-normal">
          <Checkbox
            name="payrollPositionActive"
            value="true"
            uncheckedValue="false"
            defaultChecked={values.payrollPositionActive !== 'false'}
          />
          Exerce o cargo na folha
        </Label>
        <FormField
          id={`${id}-department`}
          name="department"
          label="Departamento"
          defaultValue={values.department}
          error={state.errors?.department}
        />
        <FormField
          id={`${id}-admission-date`}
          name="admissionDate"
          type="date"
          label="Admissão"
          defaultValue={values.admissionDate}
          error={state.errors?.admissionDate}
        />
        <FormField
          id={`${id}-payroll-number`}
          name="payrollNumber"
          label="Nº na folha"
          defaultValue={values.payrollNumber}
          error={state.errors?.payrollNumber}
        />
        <JobFunctionsField
          jobFunctions={otherFunctions}
          defaultValue={values.jobFunctions ?? []}
        />
        <GroupsField groups={groups} defaultValue={values.groupIds ?? []} />
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          {pending ? <Loader mode="inline" label="Salvar" /> : 'Salvar'}
        </Button>
      </SheetFooter>
    </>
  )
}
