'use client'

import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { SettingsSection } from '@/app/components/ui/custom/settings'
import { showActionError } from '@/app/utils/action-error'
import type { Company } from '@/infra/database/types'

import { save } from './actions'
import { SubmitButton } from './submit-button'
import { SyncButton } from './sync-button'
import type { TCompanyFormValues, TCompanyState } from './types'

type TCompanyFormProps = {
  company: Company
  hasDevice: boolean
}

const toFormValues = (company: Company): TCompanyFormValues => ({
  name: company.name,
  address: company.address ?? undefined,
  cpf: company.cpf ?? undefined,
  tipoDoc: company.tipoDoc?.toString(),
  cpfCnpj: company.cpfCnpj ?? undefined,
  cei: company.cei ?? undefined,
  registration: company.registration ?? ''
})

export const CompanyForm = ({ company, hasDevice }: TCompanyFormProps) => {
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
          ? 'Os dados que o relógio de ponto guarda. Traga-os do relógio ou corrija-os aqui.'
          : 'Com o relógio de ponto cadastrado, estes dados podem ser trazidos dele.'
      }
      footer={
        <>
          {hasDevice && <SyncButton isFormPending={pending} />}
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
          description="Diz se o campo CPF/CNPJ guarda um CPF ou um CNPJ."
          defaultValue={values.tipoDoc}
          options={[
            { value: '0', label: '0 - CPF' },
            { value: '1', label: '1 - CNPJ' }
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
          label="CEI*"
          defaultValue={values.cei}
          error={errors?.cei}
        />
        <FormField
          layout="row"
          name="registration"
          label="Inscrição"
          defaultValue={values.registration}
          error={errors?.registration}
        />
      </form>
    </SettingsSection>
  )
}
