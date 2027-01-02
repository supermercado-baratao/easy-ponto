'use client'

import { Eye, EyeOff } from 'lucide-react'
import { type ComponentProps, useEffect, useRef, useState } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import { Input } from '@/app/components/ui/shadcn/input'

export type TPasswordInputProps = Omit<ComponentProps<typeof Input>, 'type'> & {
  // React resets the form after its action, which would take a password refused for a detail with it (#361). The
  // server never returns it: it only stays in the field
  keepOnReset?: boolean
}

export const PasswordInput = ({
  className,
  keepOnReset = false,
  ...props
}: TPasswordInputProps) => {
  const [visible, setVisible] = useState(false)
  const inputReference = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const input = inputReference.current
    if (!keepOnReset || !input?.form) return
    const { form } = input
    const handleReset = (): void => {
      const { value } = input
      // The event comes before the form clears the fields
      queueMicrotask(() => {
        input.value = value
      })
    }
    form.addEventListener('reset', handleReset)
    return () => form.removeEventListener('reset', handleReset)
  }, [keepOnReset])

  const Icon = visible ? EyeOff : Eye

  return (
    <div className="relative">
      <Input
        {...props}
        ref={inputReference}
        type={visible ? 'text' : 'password'}
        // A visible password is plain text for the keyboard of a phone, which would correct and capitalize it
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={className ? `pr-10 ${className}` : 'pr-10'}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        // Without the word "senha", which would give the button the name of the field
        aria-label={visible ? 'Ocultar caracteres' : 'Mostrar caracteres'}
        aria-pressed={visible}
        disabled={props.disabled}
        className="absolute inset-y-0 right-0.5 my-auto"
        onClick={() => setVisible((current) => !current)}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  )
}
