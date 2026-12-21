'use client'

import { Pencil } from 'lucide-react'
import { useState } from 'react'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'

import type { TUserOption } from '../types'
import { CREATE_PERIOD_BUTTON_ID } from '../utils'
import { PeriodForm } from './period-form'
import type { TStandbyFormValues } from './types'

export const PeriodSheet = ({
  users,
  periodLabel,
  defaultValues = {}
}: {
  users: TUserOption[]
  periodLabel?: string
  defaultValues?: TStandbyFormValues
}) => {
  const [open, setOpen] = useState(false)
  const title = periodLabel ? 'Editar período' : 'Cadastrar período'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {periodLabel ? (
        <SheetTrigger
          render={
            <IconButton
              tooltip="Editar"
              variant="ghost"
              aria-label={`Editar ${periodLabel}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger
          id={CREATE_PERIOD_BUTTON_ID}
          render={<Button variant="outline" />}
        >
          {title}
        </SheetTrigger>
      )}
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {periodLabel
              ? periodLabel.charAt(0).toLocaleUpperCase('pt-BR') +
                periodLabel.slice(1)
              : 'O tempo que o funcionário fica à disposição fora da jornada.'}
          </SheetDescription>
        </SheetHeader>
        <PeriodForm
          users={users}
          defaultValues={defaultValues}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
