'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'

// The page the action renders again removes the dialog, so the message shows when the dialog leaves: only then
// is the change on screen (#302)
export const useSuccessOnUnmount = (): ((message: string) => void) => {
  const message = useRef<string | null>(null)
  useEffect(
    () => (): void => {
      if (message.current) toast.success(message.current)
    },
    []
  )
  return (value) => {
    message.current = value
  }
}
