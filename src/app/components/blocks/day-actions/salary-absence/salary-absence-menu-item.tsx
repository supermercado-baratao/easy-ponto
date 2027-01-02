'use client'

import { Banknote } from 'lucide-react'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'

import { DropdownMenuItem } from '@/app/components/ui/shadcn/dropdown-menu'
import { showActionError } from '@/app/utils/action-error'

import type { TSalaryAction } from '../utils'
import { createSalaryAbsence, removeSalaryAbsence } from './actions'

const ACTIONS = {
  create: {
    label: 'Descontar do salário',
    success: 'Falta descontada do salário com sucesso!',
    run: createSalaryAbsence
  },
  remove: {
    label: 'Desfazer o desconto do salário',
    success: 'Desconto do salário desfeito com sucesso!',
    run: removeSalaryAbsence
  }
} as const

export const SalaryAbsenceMenuItem = ({
  userId,
  date,
  action,
  startTransition
}: {
  userId: string
  date: string
  action: TSalaryAction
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
      <Banknote aria-hidden="true" />
      {label}
    </DropdownMenuItem>
  )
}
