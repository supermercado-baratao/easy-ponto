'use client'

import { TriangleAlert } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'

import { setUp } from './actions'
import type { TSetupState } from './types'
import { getErrorSummary } from './utils'

// A toast goes away on its own, so the failure stays above the form, which clears the secret fields (#307)
const SetupErrorSummary = ({ state }: { state: TSetupState }) => {
  const { title, description } = getErrorSummary(state)
  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  )
}

export const SetupForm = () => {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TSetupState,
      formData: FormData
    ): Promise<TSetupState> => {
      const result = await setUp(previousState, formData)
      if (result.success && result.redirectTo) {
        toast.success('Conta cadastrada com sucesso!', {
          // A mistyped email would lock the person out of the next sign-in (#361)
          description: `Entre sempre com o e-mail ${String(formData.get('email'))}.`
        })
        // In the action's transition, the button stays pending until the next page renders
        router.replace(result.redirectTo)
      }
      return result
    },
    {}
  )
  const formReference = useRef<HTMLFormElement>(null)

  // Without a field error, the focus goes to the code, the first field the summary asks to retype
  useEffect(() => {
    if (pending || state.success !== false) return
    formReference.current
      ?.querySelector<HTMLElement>(
        state.errors ? '[aria-invalid="true"]' : '[name="setupToken"]'
      )
      ?.focus()
  }, [pending, state])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
    >
      {/* Mounted again for each result, so the same failure twice is still announced */}
      {!pending && state.success === false && (
        <SetupErrorSummary state={state} />
      )}
      <FormField
        name="setupToken"
        type="password"
        label="Código de configuração"
        autoComplete="one-time-code"
        description="Definido na publicação do app."
        error={state.errors?.setupToken}
      />
      <FormField
        name="companyName"
        label="Nome da empresa"
        autoComplete="organization"
        defaultValue={state.values?.companyName}
        error={state.errors?.companyName}
      />
      <FormField
        name="name"
        label="Seu nome"
        autoComplete="name"
        defaultValue={state.values?.name}
        error={state.errors?.name}
      />
      <FormField
        name="email"
        type="email"
        label="E-mail"
        autoComplete="username"
        defaultValue={state.values?.email}
        error={state.errors?.email}
      />
      <FormField
        name="password"
        type="password"
        label="Senha"
        autoComplete="new-password"
        description="Use pelo menos 8 caracteres."
        error={state.errors?.password}
      />
      <FormField
        name="passwordConfirmation"
        type="password"
        label="Confirme a senha"
        autoComplete="new-password"
        error={state.errors?.passwordConfirmation}
      />
      <Button type="submit" disabled={pending} focusableWhenDisabled>
        <PendingContent pending={pending}>Cadastrar</PendingContent>
      </Button>
    </form>
  )
}
