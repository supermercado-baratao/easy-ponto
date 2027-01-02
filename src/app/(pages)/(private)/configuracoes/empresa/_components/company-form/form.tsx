'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { DeviceCommandList } from '@/app/components/blocks/device-command/device-command-list'
import { DeviceSelect } from '@/app/components/blocks/device-command/device-select'
import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { SettingsSection } from '@/app/components/ui/custom/settings'
import { useDeviceCommands } from '@/app/hooks/use-device-commands'
import { showActionError } from '@/app/utils/action-error'
import { formatDocument } from '@/app/utils/document'
import { DOCUMENT_TYPES } from '@/constants/document-type'
import type { Company } from '@/infra/database/types'
import type { TDeviceCommandSummary } from '@/models/device-command/types'

import { save } from './actions'
import { SendButton } from './send-button'
import { SubmitButton } from './submit-button'
import { SyncButton } from './sync-button'
import type { TCompanyFormValues, TCompanyState } from './types'

type TCompanyFormProps = {
  company: Company
  devices: (TDeviceOption & { hasCompany: boolean })[]
  commands: TDeviceCommandSummary[]
}

const toFormValues = (company: Company): TCompanyFormValues => ({
  name: company.name,
  address: company.address ?? undefined,
  cpf: company.cpf ? formatDocument(company.cpf) : undefined,
  tipoDoc: company.tipoDoc?.toString(),
  cpfCnpj: company.cpfCnpj ? formatDocument(company.cpfCnpj) : undefined,
  cei: company.cei ?? undefined,
  registration: company.registration ?? ''
})

export const CompanyForm = ({
  company,
  devices,
  commands: latestCommands
}: TCompanyFormProps) => {
  const router = useRouter()
  const commands = useDeviceCommands(latestCommands)
  const [deviceId, setDeviceId] = useState('')
  const hasDevice = devices.length > 0
  const hasDeviceCompany = devices.some(
    ({ id, hasCompany }) => hasCompany && (!deviceId || id === deviceId)
  )
  const isCommandSucceeded = commands.some(
    ({ status, deviceId: id }) =>
      status === 'succeeded' && (!deviceId || id === deviceId)
  )

  // A sent company becomes the device's copy, so the note of "Trazer do relógio" goes away before the first synchronization (#274)
  useEffect(() => {
    if (isCommandSucceeded && !hasDeviceCompany) router.refresh()
  }, [isCommandSucceeded, hasDeviceCompany, router])
  const initialState: TCompanyState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  const updatedAt = company.updatedAt.toISOString()
  // An import replaces the company, so what was typed for the previous one no longer applies (#56)
  const isSameCompany = state.values?.updatedAt === updatedAt
  const values = (isSameCompany && state.values) || toFormValues(company)
  const errors = isSameCompany ? state.errors : undefined

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Dados salvos com sucesso!')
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
    <SettingsSection
      title="Dados da empresa"
      description={
        hasDevice
          ? 'Preencha e envie para o relógio, ou traga os dados dele.'
          : 'Com o relógio cadastrado, dá para enviar os dados para ele ou trazer os dele.'
      }
      footer={
        <>
          {hasDevice && (
            <>
              <SyncButton
                hasDeviceCompany={hasDeviceCompany}
                deviceId={deviceId}
                isFormPending={pending}
              />
              <SendButton
                commands={commands}
                deviceId={deviceId}
                isFormPending={pending}
              />
            </>
          )}
          <SubmitButton pending={pending} />
        </>
      }
    >
      <form
        ref={formReference}
        key={updatedAt}
        id="company-form"
        action={formAction}
        noValidate
      >
        {updatedAt && (
          <input type="hidden" name="updatedAt" value={updatedAt} />
        )}
        <FormField
          layout="row"
          name="name"
          label="Nome*"
          defaultValue={values.name}
          error={errors?.name}
        />
        <FormField
          layout="row"
          name="address"
          label="Endereço*"
          defaultValue={values.address}
          error={errors?.address}
        />
        <FormField
          layout="row"
          name="cpf"
          label="CPF do Responsável*"
          defaultValue={values.cpf}
          error={errors?.cpf}
        />
        <Select
          layout="row"
          name="tipoDoc"
          label="Tipo de Documento*"
          placeholder="Tipo utilizado no campo CPF/CNPJ"
          defaultValue={values.tipoDoc}
          options={[
            {
              value: String(DOCUMENT_TYPES.cnpj),
              label: `${DOCUMENT_TYPES.cnpj} - CNPJ`
            },
            {
              value: String(DOCUMENT_TYPES.cpf),
              label: `${DOCUMENT_TYPES.cpf} - CPF`
            }
          ]}
          error={errors?.tipoDoc}
        />
        <FormField
          layout="row"
          name="cpfCnpj"
          label="CPF/CNPJ*"
          defaultValue={values.cpfCnpj}
          error={errors?.cpfCnpj}
        />
        <FormField
          layout="row"
          name="cei"
          label="CEI"
          defaultValue={values.cei}
          error={errors?.cei}
        />
        <FormField
          layout="row"
          name="registration"
          label="Inscrição"
          description="Não vem do relógio. Preencha ou traga na importação do relatório."
          defaultValue={values.registration}
          error={errors?.registration}
        />
      </form>
      <DeviceSelect
        id="company-device"
        label="Relógio para enviar ou trazer os dados"
        layout="row"
        devices={devices}
        onValueChange={setDeviceId}
      />
      {commands.length > 0 && (
        <div className="border-t py-5">
          <DeviceCommandList commands={commands} />
        </div>
      )}
    </SettingsSection>
  )
}
