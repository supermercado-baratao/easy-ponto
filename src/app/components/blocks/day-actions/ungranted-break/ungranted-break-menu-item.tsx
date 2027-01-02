'use client'

import { Coffee } from 'lucide-react'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'

import { DropdownMenuItem } from '@/app/components/ui/shadcn/dropdown-menu'
import { showActionError } from '@/app/utils/action-error'

import type { TBreakAction } from '../utils'
import { markUngrantedBreak, unmarkUngrantedBreak } from './actions'

const ACTIONS = {
  mark: {
    label: 'Marcar intervalo como não concedido',
    success: 'Intervalo marcado como não concedido!',
    run: markUngrantedBreak
  },
  unmark: {
    label: 'Desfazer intervalo não concedido',
    success: 'O intervalo pré-assinalado voltou a ser descontado!',
    run: unmarkUngrantedBreak
  }
} as const

export const UngrantedBreakMenuItem = ({
  userId,
  date,
  action,
  startTransition
}: {
  userId: string
  date: string
  action: TBreakAction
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
      <Coffee aria-hidden="true" />
      {label}
    </DropdownMenuItem>
  )
}
