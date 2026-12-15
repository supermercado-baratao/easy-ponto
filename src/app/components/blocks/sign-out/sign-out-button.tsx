'use client'

import { useFormStatus } from 'react-dom'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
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
      <PendingContent pending={pending}>Sair</PendingContent>
    </Button>
  )
}

export const SignOutButton = () => (
  <form action={signOut}>
    <SubmitButton />
  </form>
)
