'use client'

import { Fingerprint } from 'lucide-react'
import { useActionState, useState } from 'react'

import { DeviceCommandList } from '@/app/components/blocks/device-command/device-command-list'
import { DeviceSelect } from '@/app/components/blocks/device-command/device-select'
import type {
  TDeviceCommandState,
  TDeviceOption
} from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/app/components/ui/shadcn/dialog'
import { useDeviceCommands } from '@/app/hooks/use-device-commands'
import { showActionError } from '@/app/utils/action-error'
import { getDeviceNames } from '@/app/utils/device-command'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { sendToDevice } from './actions'
import { RemoveFromDeviceDialog } from './remove-from-device-dialog'

const getPlaceText = (devices: TDeviceOption[], ids: string[]): string => {
  if (ids.length === 0) return 'Não está cadastrado no relógio.'
  return devices.length > 1
    ? `Cadastrado em: ${getDeviceNames(devices, ids)}.`
    : 'Cadastrado no relógio.'
}

export const DeviceDialog = ({
  id,
  name,
  devices,
  deviceIds,
  active,
  commands: latest
}: {
  id: string
  name: string
  devices: TDeviceOption[]
  deviceIds: string[]
  active: boolean
  commands: TDeviceCommandSummary[]
}) => {
  const [open, setOpen] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)
  const [deviceId, setDeviceId] = useState('')
  const commands = useDeviceCommands(latest, open)
  const [, sendAction, sending] = useActionState(
    async (
      state: TDeviceCommandState,
      formData: FormData
    ): Promise<TDeviceCommandState> => {
      const result = await sendToDevice(state, formData)
      if (result.success && result.data) {
        showDeviceCommandResults(result.data)
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const isBusy = sending || commands.some((command) => isOpenCommand(command))

  const onEveryDevice =
    devices.length > 0 &&
    devices.every((device) => deviceIds.includes(device.id))
  // The device may still hold someone dismissed whom Easy Ponto hasn't seen there, and the next synchronization
  // brings anyone else
  const canRemove = deviceIds.length > 0 || !active

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <IconButton
            tooltip="Relógio de ponto"
            variant="ghost"
            aria-label={`Relógio de ponto de ${name}`}
          />
        }
      >
        <Fingerprint aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Relógio de ponto</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 text-sm">
          <p>{getPlaceText(devices, deviceIds)}</p>
          {active && (
            <p className="text-muted-foreground">
              Enviar cadastra ou atualiza o nome, o documento e a matrícula. A
              biometria é cadastrada no próprio relógio.
            </p>
          )}
          {active && (
            <DeviceSelect
              id={`${id}-send-device`}
              label="Enviar para"
              devices={devices}
              onValueChange={setDeviceId}
            />
          )}
          <DeviceCommandList commands={commands} />
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Fechar
          </DialogClose>
          {canRemove && (
            <Button
              variant="outline"
              disabled={isBusy}
              focusableWhenDisabled
              onClick={() => setConfirmingRemoval(true)}
            >
              Remover do relógio
            </Button>
          )}
          {active && (
            <form action={sendAction}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="deviceId" value={deviceId} />
              <Button
                type="submit"
                variant={onEveryDevice ? 'outline' : 'default'}
                disabled={isBusy}
                focusableWhenDisabled
                className="w-full"
              >
                <PendingContent pending={sending}>
                  {onEveryDevice ? 'Enviar de novo' : 'Enviar para o relógio'}
                </PendingContent>
              </Button>
            </form>
          )}
        </DialogFooter>
        <RemoveFromDeviceDialog
          id={id}
          name={name}
          devices={devices}
          deviceIds={deviceIds}
          open={confirmingRemoval}
          onOpenChange={setConfirmingRemoval}
        />
      </DialogContent>
    </Dialog>
  )
}
