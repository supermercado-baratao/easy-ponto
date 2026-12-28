'use client'

import { Fingerprint } from 'lucide-react'
import { useActionState, useState } from 'react'

import { DeviceCommandStatus } from '@/app/components/blocks/device-command/device-command-status'
import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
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
import { useDeviceCommand } from '@/app/hooks/use-device-command'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { sendToDevice } from './actions'
import { RemoveFromDeviceDialog } from './remove-from-device-dialog'

export const DeviceDialog = ({
  id,
  name,
  onDevice,
  active,
  command: latest
}: {
  id: string
  name: string
  onDevice: boolean
  active: boolean
  command: TDeviceCommandSummary | null
}) => {
  const [open, setOpen] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)
  const command = useDeviceCommand(latest, open)
  const [, sendAction, sending] = useActionState(
    async (
      state: TDeviceCommandState,
      formData: FormData
    ): Promise<TDeviceCommandState> => {
      const result = await sendToDevice(state, formData)
      if (result.success && result.data) {
        showDeviceCommandResult(result.data)
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const isBusy = sending || (command !== null && isOpenCommand(command))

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
          <p>
            {onDevice
              ? 'Cadastrado no relógio.'
              : 'Não está cadastrado no relógio.'}
          </p>
          {active && (
            <p className="text-muted-foreground">
              Enviar cadastra o funcionário no relógio, ou altera o cadastro que
              já está nele, com o nome, o PIS ou o CPF, conforme o relógio, e a
              matrícula do Easy Ponto. A biometria continua sendo cadastrada no
              próprio relógio.
            </p>
          )}
          {command && <DeviceCommandStatus command={command} />}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Fechar
          </DialogClose>
          {/* The device may hold someone Easy Ponto hasn't seen there yet, so removing is always offered */}
          <Button
            variant="outline"
            disabled={isBusy}
            focusableWhenDisabled
            onClick={() => setConfirmingRemoval(true)}
          >
            Remover do relógio
          </Button>
          {active && (
            <form action={sendAction}>
              <input type="hidden" name="id" value={id} />
              <Button
                type="submit"
                disabled={isBusy}
                focusableWhenDisabled
                className="w-full"
              >
                <PendingContent pending={sending}>
                  Enviar para o relógio
                </PendingContent>
              </Button>
            </form>
          )}
        </DialogFooter>
        <RemoveFromDeviceDialog
          id={id}
          name={name}
          open={confirmingRemoval}
          onOpenChange={setConfirmingRemoval}
        />
      </DialogContent>
    </Dialog>
  )
}
