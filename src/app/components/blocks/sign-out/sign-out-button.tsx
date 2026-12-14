'use client'

import { useFormStatus } from 'react-dom'

import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'

import { signOut } from './actions'

const SubmitButton = () => {
  const { pending } = useFormStatus()

  return (
    <Button
      type="submit"
      variant="outline"
      disabled={pending}
      focusableWhenDisabled
    >
      {pending ? <Loader mode="inline" label="Sair" /> : 'Sair'}
    </Button>
  )
}

export const SignOutButton = () => (
  <form action={signOut}>
    <SubmitButton />
  </form>
)
