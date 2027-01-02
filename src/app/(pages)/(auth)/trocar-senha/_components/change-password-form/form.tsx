'use client'

import { useActionState, useRef } from 'react'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { useAuthFormFeedback } from '@/app/hooks/use-auth-form-feedback'

import { save } from './actions'
import type { TChangePasswordState } from './types'

export const ChangePasswordForm = ({
  mustChangePassword
}: {
  mustChangePassword: boolean
}) => {
  const initialState: TChangePasswordState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  useAuthFormFeedback(state, pending, formReference)

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
    >
      <FormField
        name="currentPassword"
        type="password"
        label="Senha atual"
        autoComplete="current-password"
        keepOnReset
        description={
          mustChangePassword
            ? 'A que você acabou de usar para entrar.'
            : undefined
        }
        error={state.errors?.currentPassword}
      />
      <FormField
        name="newPassword"
        type="password"
        label="Nova senha"
        autoComplete="new-password"
        keepOnReset
        description="Use pelo menos 8 caracteres, diferente da senha atual."
        error={state.errors?.newPassword}
      />
      <FormField
        name="passwordConfirmation"
        type="password"
        label="Confirme a nova senha"
        keepOnReset
        autoComplete="new-password"
        error={state.errors?.passwordConfirmation}
      />
      <Button type="submit" disabled={pending} focusableWhenDisabled>
        <PendingContent pending={pending}>Salvar</PendingContent>
      </Button>
    </form>
  )
}
