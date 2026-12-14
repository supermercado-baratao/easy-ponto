'use client'

import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import {
  SettingsRow,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import {
  DEFAULT_DEVICE_MODEL,
  DEVICE_MODEL_LABELS,
  DEVICE_MODELS
} from '@/models/device/utils'

import { save } from './actions'
import { TDeviceFormState, TDeviceFormValues } from './types'

export const DeviceForm = ({
  deviceCredentials
}: {
  deviceCredentials: TDeviceFormValues | null
}) => {
  const initialState: TDeviceFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  const values = state.values ?? deviceCredentials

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
      title="Conexão"
      description="O agente de sincronização usa estes dados para entrar no relógio pela rede da loja."
      footer={
        <Button
          type="submit"
          form="device-form"
          disabled={pending}
          focusableWhenDisabled
        >
          {pending ? (
            <Loader mode="inline" label="Salvar conexão" />
          ) : (
            'Salvar conexão'
          )}
        </Button>
      }
    >
      <form
        key={deviceCredentials?.updatedAt.toISOString()}
        ref={formReference}
        id="device-form"
        action={formAction}
        noValidate
      >
        <Select
          layout="row"
          name="model"
          label="Modelo do relógio"
          placeholder="Selecione o modelo"
          defaultValue={values?.model ?? DEFAULT_DEVICE_MODEL}
          options={DEVICE_MODELS.map((model) => ({
            value: model,
            label: DEVICE_MODEL_LABELS[model]
          }))}
          error={state.errors?.model}
        />
        <FormField
          layout="row"
          name="ip"
          label="Endereço IPV4"
          description="O endereço do relógio na rede da loja."
          defaultValue={values?.ip}
          error={state.errors?.ip}
        />
        <FormField
          layout="row"
          name="login"
          label="Login"
          description="O login de administrador do relógio."
          defaultValue={values?.login}
          autoComplete="off"
          error={state.errors?.login}
        />
        <FormField
          layout="row"
          name="password"
          type="password"
          label="Senha"
          autoComplete="new-password"
          description={
            deviceCredentials
              ? 'Deixe em branco para manter a senha atual.'
              : undefined
          }
          error={state.errors?.password}
        />
      </form>
      {deviceCredentials && (
        <SettingsRow
          label="Número de fabricação"
          description={
            deviceCredentials.serialNumber
              ? undefined
              : 'O agente de sincronização lê o número na primeira sincronização com o relógio.'
          }
        >
          <p className="font-mono text-sm">
            {deviceCredentials.serialNumber ?? '—'}
          </p>
        </SettingsRow>
      )}
    </SettingsSection>
  )
}
