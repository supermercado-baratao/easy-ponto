'use client'

import { Undo2 } from 'lucide-react'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'

import { DropdownMenuItem } from '@/app/components/ui/shadcn/dropdown-menu'
import { showActionError } from '@/app/utils/action-error'

import { removeScheduleAcceptance } from './actions'

export const RemoveScheduleAcceptanceMenuItem = ({
  userId,
  date,
  startTransition
}: {
  userId: string
  date: string
  startTransition: TransitionStartFunction
}) => (
  <DropdownMenuItem
    onClick={() =>
      startTransition(async () => {
        const result = await removeScheduleAcceptance(userId, date)
        if (result.success)
          toast.success('O horário do dia deixou de ser aceito!')
        else showActionError(result)
      })
    }
  >
    <Undo2 aria-hidden="true" />
    Desfazer horário aceito
  </DropdownMenuItem>
)
