'use client'

import { Power, PowerOff } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { deactivateDevice, reactivateDevice } from './actions'

const COPY = {
  deactivate: {
    label: 'Desativar',
    title: 'Desativar o relógio?',
    description:
      'O agente deixa de ler o relógio e de enviar comandos a ele. As batidas dele continuam no Easy Ponto, e, se for reativado, a leitura continua do último registro recebido (NSR).',
    success: 'Relógio desativado!'
  },
  reactivate: {
    label: 'Reativar',
    title: 'Reativar o relógio?',
    description:
      'O agente volta a ler o relógio na próxima sincronização, a partir do último registro recebido (NSR). Confira antes se o endereço IP ainda é o mesmo.',
    success: 'Relógio reativado!'
  }
}

export const ActivationButton = ({
  id,
  name,
  isActive
}: {
  id: string
  name: string
  isActive: boolean
}) => {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const copy = isActive ? COPY.deactivate : COPY.reactivate
  const Icon = isActive ? PowerOff : Power

  const submit = (): void =>
    startTransition(async () => {
      const result = await (isActive
        ? deactivateDevice(id)
        : reactivateDevice(id))
      setOpen(false)
      if (result.success) toast.success(copy.success)
      else showActionError(result)
    })

  return (
    <AlertDialog
      open={open}
      onOpenChange={(isOpen) => !pending && setOpen(isOpen)}
    >
      <AlertDialogTrigger
        render={
          <IconButton
            tooltip={copy.label}
            variant="ghost"
            aria-label={`${copy.label} ${name}`}
          />
        }
      >
        <Icon aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {name}: {copy.description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <Button
            type="button"
            disabled={pending}
            focusableWhenDisabled
            onClick={submit}
          >
            <PendingContent pending={pending}>{copy.label}</PendingContent>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
