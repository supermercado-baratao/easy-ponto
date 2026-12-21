'use client'

import { CalendarPlus, Pencil } from 'lucide-react'
import { useState } from 'react'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import {
  BLOCKED_DAYS_BEFORE_REST,
  formatDays,
  MAX_VACATION_PERIODS,
  MIN_LONG_PERIOD_DAYS,
  MIN_PERIOD_DAYS
} from '@/models/vacation-plan/utils'

import { PeriodForm } from './period-form'
import type { TPeriodFormValues } from './types'

export const PeriodSheet = ({
  triggerId,
  label,
  userName,
  acquisitionLabel,
  remainingDays,
  defaultValues
}: {
  triggerId?: string
  label: string
  userName: string
  acquisitionLabel: string
  remainingDays: number
  defaultValues: TPeriodFormValues
}) => {
  const [open, setOpen] = useState(false)
  const editing = !!defaultValues.id

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <IconButton
            tooltip={editing ? 'Editar' : 'Planejar as férias'}
            id={triggerId}
            variant="ghost"
            aria-label={label}
          />
        }
      >
        {editing ? (
          <Pencil aria-hidden="true" />
        ) : (
          <CalendarPlus aria-hidden="true" />
        )}
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {editing ? 'Editar férias' : 'Planejar férias'}
          </SheetTitle>
          <SheetDescription>
            {userName}, período aquisitivo de {acquisitionLabel}.{' '}
            {editing
              ? ''
              : `${remainingDays > 0 ? formatDays(remainingDays) : 'Nenhum dia'} a planejar. `}
            As férias podem ser divididas em até {MAX_VACATION_PERIODS}{' '}
            períodos, um de pelo menos {MIN_LONG_PERIOD_DAYS} dias e os outros
            de pelo menos {MIN_PERIOD_DAYS}, e não começam nos{' '}
            {BLOCKED_DAYS_BEFORE_REST} dias antes de um feriado ou de uma folga
            da escala.
          </SheetDescription>
        </SheetHeader>
        <PeriodForm
          defaultValues={defaultValues}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
