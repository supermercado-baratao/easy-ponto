'use client'

import { UserX } from 'lucide-react'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'

import { DropdownMenuItem } from '@/app/components/ui/shadcn/dropdown-menu'
import { showActionError } from '@/app/utils/action-error'

import type { TExceptionAction } from '../utils'
import { createExceptionAbsence, removeExceptionAbsence } from './actions'

const ACTIONS = {
  create: {
    label: 'Registrar falta',
    success: 'Falta registrada com sucesso!',
    run: createExceptionAbsence
  },
  remove: {
    label: 'Remover falta',
    success: 'Falta removida com sucesso!',
    run: removeExceptionAbsence
  }
} as const

export const ExceptionAbsenceMenuItem = ({
  userId,
  date,
  action,
  startTransition
}: {
  userId: string
  date: string
  action: TExceptionAction
  startTransition: TransitionStartFunction
}) => {
  const { label, success, run } = ACTIONS[action]

  return (
    <DropdownMenuItem
      onClick={() =>
        startTransition(async () => {
          const result = await run(userId, date)
          if (result.success) toast.success(success)
          else showActionError(result)
        })
      }
    >
      <UserX aria-hidden="true" />
      {label}
    </DropdownMenuItem>
  )
}
