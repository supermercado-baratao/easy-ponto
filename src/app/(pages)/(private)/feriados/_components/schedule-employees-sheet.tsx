'use client'

import { CalendarPlus } from 'lucide-react'
import { useState } from 'react'

import { BulkAdjustmentForm } from '@/app/components/blocks/bulk-adjustment/bulk-adjustment-form'
import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'

import type { THolidayRow, TTeamOptions } from './types'
import { getHolidayLabel, getScheduleFormValues } from './utils'

const NO_FILTERS: TUsersFilterValues = {
  name: '',
  position: null,
  status: null,
  contractType: null,
  group: null,
  jobFunction: null
}

export const ScheduleEmployeesSheet = ({
  holiday,
  team
}: {
  holiday: THolidayRow
  team: TTeamOptions
}) => {
  const [open, setOpen] = useState(false)
  const label = getHolidayLabel(holiday)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <IconButton
            tooltip="Escalar"
            variant="ghost"
            aria-label={`Escalar funcionários para ${label}`}
          />
        }
      >
        <CalendarPlus aria-hidden="true" />
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Escalar funcionários</SheetTitle>
          <SheetDescription>
            {`${label}. Marque quem trabalha no feriado. Quem já tem um ajuste nesse dia fica de fora, e a prévia mostra quem são antes de salvar.`}
          </SheetDescription>
        </SheetHeader>
        <BulkAdjustmentForm
          {...team}
          defaultFilters={NO_FILTERS}
          defaultValues={getScheduleFormValues(holiday)}
          startsMarked={false}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
