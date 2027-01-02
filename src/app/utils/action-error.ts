import { toast } from 'sonner'

import type { TActionError } from '@/entry/action'

// An error says what to do next, so it stays longer than the other toasts
const ERROR_DURATION = 10_000

export const showActionError = ({
  fatalError,
  message,
  action
}: TActionError): boolean => {
  if (message) {
    toast.error(message, { description: action, duration: ERROR_DURATION })
    return true
  }
  if (!fatalError) return false
  toast.error('Um erro inesperado aconteceu!', {
    description: 'Atualize a página e tente novamente.',
    duration: ERROR_DURATION
  })
  return true
}
