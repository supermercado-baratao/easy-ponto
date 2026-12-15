'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button, buttonVariants } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import { PLATFORM_PATH } from '@/app/utils/platform'

import { createCompany } from './actions'
import type { TCreateCompanyFormState } from './types'

export const CreateCompanyForm = () => {
  const initialState: TCreateCompanyFormState = {}
  const [state, formAction, pending] = useActionState(
    createCompany,
    initialState
  )
  const values = state.values ?? {}
  const formReference = useRef<HTMLFormElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success(
        state.data?.isNewAccount
          ? 'Empresa cadastrada com sucesso!'
          : 'Empresa cadastrada com sucesso! O proprietário já tinha conta e continua com a senha que usa.'
      )
      router.push(PLATFORM_PATH)
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, router])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
    >
      <FormField
        name="companyName"
        label="Nome da empresa"
        autoComplete="off"
        defaultValue={values.companyName}
        error={state.errors?.companyName}
      />
      <FormField
        name="name"
        label="Nome do proprietário"
        autoComplete="off"
        defaultValue={values.name}
        error={state.errors?.name}
      />
      <FormField
        name="email"
        type="email"
        label="E-mail do proprietário"
        autoComplete="off"
        defaultValue={values.email}
        error={state.errors?.email}
      />
      <FormField
        name="password"
        type="password"
        label="Senha temporária"
        autoComplete="new-password"
        description="Passe essa senha para a pessoa: no primeiro acesso, ela cria uma nova. Se o e-mail já tiver conta, a pessoa continua com a senha que já usa."
        error={state.errors?.password}
      />
      <div className="flex justify-end gap-2">
        <Link
          href={PLATFORM_PATH}
          className={buttonVariants({ variant: 'outline' })}
        >
          Cancelar
        </Link>
        <Button type="submit" disabled={pending} focusableWhenDisabled>
          <PendingContent pending={pending}>Cadastrar</PendingContent>
        </Button>
      </div>
    </form>
  )
}
