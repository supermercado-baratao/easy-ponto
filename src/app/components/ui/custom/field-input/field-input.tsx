import type { ComponentProps } from 'react'

import { Input } from '@/app/components/ui/shadcn/input'

import { MaskedInput } from './masked-input'
import { PasswordInput, type TPasswordInputProps } from './password-input'

export type TFieldInputProps = ComponentProps<typeof Input> &
  Pick<TPasswordInputProps, 'keepOnReset'>

// The input of every form of the app: a `date`, `month` or `time` never follows the language of the browser, and a
// `password` can be shown (#361)
export const FieldInput = ({
  type,
  max,
  keepOnReset,
  ...props
}: TFieldInputProps) => {
  switch (type) {
    case 'date': {
      return <MaskedInput {...props} kind="date" max={max?.toString()} />
    }
    case 'month': {
      return <MaskedInput {...props} kind="month" />
    }
    case 'time': {
      return <MaskedInput {...props} kind="time" />
    }
    case 'password': {
      return <PasswordInput {...props} keepOnReset={keepOnReset} />
    }
    default: {
      return <Input {...props} type={type} max={max} />
    }
  }
}
