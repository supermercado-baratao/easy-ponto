'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { useResetKey } from '@/app/hooks/use-reset-key'
import { showActionError } from '@/app/utils/action-error'
import {
  CONTRACT_TYPE_LABELS,
  CONTRACT_VARIANT_LABELS,
  UNTRACKED_REASON_LABELS
} from '@/app/utils/contract-type'
import { DISMISSAL_REASON_OPTIONS } from '@/app/utils/dismissal'
import { SEX_LABELS } from '@/app/utils/user-sex'
import { STATUS_LABELS } from '@/app/utils/user-status'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { findPayrollFunction } from '@/models/job-function/utils'
import {
  CONTRACT_TYPES,
  getContractVariants,
  UNTRACKED_REASONS,
  USER_SEXES,
  USER_STATUSES
} from '@/models/user/utils'

import { save } from './actions'
import { DeviceFields } from './device-fields'
import { GroupsField, JobFunctionsField } from './organization-fields'
import type { TUserFormState, TUserFormValues } from './types'

const STATUS_OPTIONS = USER_STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABELS[status]
}))

const CONTRACT_TYPE_OPTIONS = CONTRACT_TYPES.map((contractType) => ({
  value: contractType,
  label: CONTRACT_TYPE_LABELS[contractType]
}))

const UNTRACKED_REASON_OPTIONS = UNTRACKED_REASONS.map((reason) => ({
  value: reason,
  label: UNTRACKED_REASON_LABELS[reason]
}))

const CONTRACT_VARIANT_DESCRIPTIONS: Partial<Record<string, string>> = {
  'part-time': 'As duas opções do tempo parcial (CLT, art. 58-A).',
  apprentice:
    'As horas da aprendizagem teórica também contam no limite (CLT, art. 432), mas não são batidas no relógio.',
  intern: 'A jornada do termo de compromisso (Lei 11.788/2008, art. 10).'
}

const SEX_OPTIONS = [
  { value: null, label: 'Não informado' },
  ...USER_SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))
]

export const UserForm = ({
  groups,
  jobFunctions,
  onDevice,
  defaultValues,
  onSaved,
  onRemoveFromDevice
}: {
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  onDevice: boolean
  defaultValues: TUserFormValues
  onSaved: () => void
  onRemoveFromDevice: () => void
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
  const [contractType, setContractType] = useState(values.contractType)
  // The contract type Select remounts with the values the action returns, so the inciso field follows it
  const [returnedContractType, setReturnedContractType] = useState(
    values.contractType
  )
  if (values.contractType !== returnedContractType) {
    setReturnedContractType(values.contractType)
    setContractType(values.contractType)
  }
  const resetKey = useResetKey(state)
  const contractVariants = getContractVariants(contractType)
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

  // A dismissed employee still on the device may still punch, so the editor is asked to remove them (#231)
  const remindDeviceRemoval = (): void => {
    toast.warning('O funcionário continua cadastrado no relógio.', {
      description: 'Remova-o para que ele não consiga mais bater o ponto.',
      duration: Infinity,
      action: { label: 'Remover do relógio', onClick: onRemoveFromDevice }
    })
  }

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Funcionário salvo com sucesso!')
      const isNewDismissal =
        status === 'dismissed' && defaultValues.status !== 'dismissed'
      if (onDevice && isNewDismissal) remindDeviceRemoval()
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
        <DeviceFields id={id} values={values} errors={state.errors} />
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
          id={`${id}-contract-type`}
          name="contractType"
          label="Tipo de contrato"
          placeholder="Selecione o tipo de contrato"
          options={CONTRACT_TYPE_OPTIONS}
          defaultValue={values.contractType}
          onValueChange={(value) => {
            if (value) setContractType(value)
          }}
          error={state.errors?.contractType}
        />
        {contractType === 'untracked' && (
          <Select
            id={`${id}-untracked-reason`}
            name="untrackedReason"
            label="Inciso do art. 62"
            placeholder="Selecione o inciso"
            options={UNTRACKED_REASON_OPTIONS}
            defaultValue={values.untrackedReason || undefined}
            description="As batidas continuam registradas, mas a jornada, o banco de horas e as pendências não são calculados para o funcionário."
            error={state.errors?.untrackedReason}
          />
        )}
        {contractVariants.length > 0 && (
          <Select
            // Each type has limits of its own, so changing the type clears the choice
            key={contractType}
            id={`${id}-contract-variant`}
            name="contractVariant"
            label="Limite do contrato"
            placeholder="Selecione o limite"
            options={contractVariants.map((variant) => ({
              value: variant,
              label: CONTRACT_VARIANT_LABELS[variant]
            }))}
            defaultValue={contractVariants.find(
              (variant) => variant === values.contractVariant
            )}
            description={
              contractType && CONTRACT_VARIANT_DESCRIPTIONS[contractType]
            }
            error={state.errors?.contractVariant}
          />
        )}
        {contractType === 'part-time' && (
          <FormField
            id={`${id}-contract-weekly-minutes`}
            name="contractWeeklyMinutes"
            label="Horas semanais do contrato"
            description="Em horas e minutos, por exemplo 25:00. O que passar delas na semana, de segunda a domingo, é hora extra, mesmo que esteja na escala."
            defaultValue={values.contractWeeklyMinutes}
            error={state.errors?.contractWeeklyMinutes}
          />
        )}
        <FormField
          id={`${id}-birth-date`}
          name="birthDate"
          type="date"
          label="Data de nascimento"
          description="Antes dos 18 anos, o trabalho noturno e a hora extra do funcionário geram alertas."
          defaultValue={values.birthDate}
          error={state.errors?.birthDate}
        />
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
        <div className="grid gap-3">
          <Label className="font-normal">
            <Checkbox
              // React resets the form after the action, so the box mounts again with the typed value
              key={values.paidBreakExempt}
              name="paidBreakExempt"
              value="true"
              uncheckedValue="false"
              defaultChecked={values.paidBreakExempt === 'true'}
              aria-describedby={`${id}-paid-break-exempt-description`}
            />
            Isento de bater as pausas remuneradas
          </Label>
          <p
            id={`${id}-paid-break-exempt-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            Com as pausas remuneradas ligadas no regime de jornada, Registros de
            Ponto não avisa das pausas que o funcionário não bateu. As que ele
            bater continuam pagas.
          </p>
        </div>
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
            // React resets the form after the action, so the box mounts again with the typed value
            key={values.payrollPositionActive}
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
          resetKey={resetKey}
        />
        <GroupsField
          groups={groups}
          defaultValue={values.groupIds ?? []}
          resetKey={resetKey}
        />
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
