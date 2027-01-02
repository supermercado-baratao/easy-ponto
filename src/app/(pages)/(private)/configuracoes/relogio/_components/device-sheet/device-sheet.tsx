'use client'

import { Pencil } from 'lucide-react'
import { useActionState, useEffect, useEffectEvent, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import { useCreateSheet } from '@/app/hooks/use-create-sheet'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceSummary } from '@/models/device/types'
import {
  DEFAULT_DEVICE_MODEL,
  DEVICE_MODEL_LABELS,
  DEVICE_MODELS
} from '@/models/device/utils'

import { ADD_DEVICE_BUTTON_ID } from '../synchronization/utils'
import { save } from './actions'
import type { TDeviceFormState, TDeviceFormValues } from './types'

const toFormValues = (device: TDeviceSummary): TDeviceFormValues => ({
  name: device.name,
  model: device.model,
  ip: device.ip ?? '',
  login: device.login ?? '',
  syncStartDate: device.syncStartDate ?? ''
})

const DeviceForm = ({
  device,
  onSaved
}: {
  device?: TDeviceSummary
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const initialState: TDeviceFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  const values = state.values ?? (device ? toFormValues(device) : {})
  const showResult = useEffectEvent(() => {
    if (state.success) {
      toast.success(
        device
          ? 'Relógio salvo com sucesso!'
          : 'Relógio adicionado com sucesso!'
      )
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
  })

  useEffect(() => {
    if (!pending) showResult()
  }, [pending, state])

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {device && <input type="hidden" name="id" value={device.id} />}
        <FormField
          id={`${id}-name`}
          name="name"
          label="Nome"
          description="Onde o relógio fica, como Entrada ou Depósito."
          defaultValue={values.name}
          error={state.errors?.name}
        />
        <Select
          id={`${id}-model`}
          name="model"
          label="Modelo do relógio"
          placeholder="Selecione o modelo"
          defaultValue={values.model ?? DEFAULT_DEVICE_MODEL}
          options={DEVICE_MODELS.map((model) => ({
            value: model,
            label: DEVICE_MODEL_LABELS[model]
          }))}
          error={state.errors?.model}
        />
        <FormField
          id={`${id}-ip`}
          name="ip"
          label="Endereço IPV4"
          description="O endereço do relógio na rede da loja."
          defaultValue={values.ip}
          error={state.errors?.ip}
        />
        <FormField
          id={`${id}-login`}
          name="login"
          label="Login"
          description="O login de administrador do relógio."
          defaultValue={values.login}
          autoComplete="off"
          error={state.errors?.login}
        />
        <FormField
          id={`${id}-password`}
          name="password"
          type="password"
          label="Senha"
          autoComplete="new-password"
          description={
            device?.ip
              ? 'Deixe em branco para manter a senha atual.'
              : undefined
          }
          error={state.errors?.password}
        />
        <FormField
          id={`${id}-start-date`}
          name="syncStartDate"
          type="date"
          label="Sincronizar a partir de"
          description={
            device && device.lastNsr !== null
              ? 'As próximas sincronizações continuam do último registro recebido (NSR). As batidas anteriores a esta data não são salvas.'
              : 'A primeira sincronização lê as batidas do relógio a partir desta data.'
          }
          defaultValue={values.syncStartDate}
          error={state.errors?.syncStartDate}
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
          <PendingContent pending={pending}>
            {device ? 'Salvar' : 'Adicionar'}
          </PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}

export const DeviceSheet = ({
  device,
  defaultOpen = false,
  isTriggerHidden = false
}: {
  device?: TDeviceSummary
  defaultOpen?: boolean
  // The empty list has a button of its own, which clicks this one
  isTriggerHidden?: boolean
}) => {
  const [open, setOpen] = useCreateSheet(defaultOpen)
  const title = device ? 'Editar relógio' : 'Adicionar relógio'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {device ? (
        <SheetTrigger
          render={
            <IconButton
              tooltip="Editar"
              variant="ghost"
              aria-label={`Editar ${device.name}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger
          id={ADD_DEVICE_BUTTON_ID}
          hidden={isTriggerHidden}
          render={<Button variant="outline" />}
        >
          {title}
        </SheetTrigger>
      )}
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {device
              ? device.name
              : 'O agente de sincronização usa estes dados para entrar no relógio pela rede da loja.'}
          </SheetDescription>
        </SheetHeader>
        <DeviceForm device={device} onSaved={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}
