'use client'

import { KeyRound } from 'lucide-react'
import { useActionState, useState } from 'react'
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

import { resetPassword } from './actions'
import type { TResetPasswordState } from './types'

export const ResetPasswordButton = ({
  id,
  name
}: {
  id: string
  name: string
}) => {
  const initialState: TResetPasswordState = {}
  const [open, setOpen] = useState(false)
  const [, formAction, pending] = useActionState(
    async (
      previousState: TResetPasswordState,
      formData: FormData
    ): Promise<TResetPasswordState> => {
      const result = await resetPassword(previousState, formData)
      if (result.success) {
        toast.success('Senha redefinida com sucesso!')
        setOpen(false)
      } else {
        showActionError(result)
        if (result.message) setOpen(false)
      }
      return result
    },
    initialState
  )

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <IconButton
            tooltip="Redefinir a senha"
            variant="ghost"
            aria-label={`Redefinir a senha de ${name}`}
          />
        }
      >
        <KeyRound aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Redefinir a senha?</AlertDialogTitle>
          <AlertDialogDescription>
            A senha de {name} volta a ser a senha padrão: os cinco primeiros
            dígitos do CPF seguidos do último nome, em minúsculas e sem acentos.
            No próximo acesso, será preciso criar uma nova senha.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="id" value={id} />
            <Button
              type="submit"
              disabled={pending}
              focusableWhenDisabled
              className="w-full"
            >
              <PendingContent pending={pending}>Redefinir</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
