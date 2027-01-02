'use client'

import { CalendarPlus } from 'lucide-react'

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
import { useCreateSheet } from '@/app/hooks/use-create-sheet'
import { SCHEDULE_HOLIDAY_PARAMETER } from '@/app/utils/holiday'

import type { THolidayRow, TScheduleRequest, TTeamOptions } from './types'
import {
  getHolidayLabel,
  getOpeningHours,
  getScheduleFormValues
} from './utils'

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
  team,
  request
}: {
  holiday: THolidayRow
  team: TTeamOptions
  // The link of a pending item opens the form with the employees to schedule marked
  request: TScheduleRequest | null
}) => {
  const [open, setOpen] = useCreateSheet(!!request, SCHEDULE_HOLIDAY_PARAMETER)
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
            {`${label}${getOpeningHours(holiday) ? `, aberto das ${getOpeningHours(holiday)}` : ''}. ${
              request && request.userIds.length > 0
                ? 'Quem bateu o ponto sem ter sido escalado já está marcado: desmarque quem não devia trabalhar.'
                : 'Marque quem trabalha no feriado.'
            }`}
          </SheetDescription>
        </SheetHeader>
        <BulkAdjustmentForm
          {...team}
          defaultFilters={NO_FILTERS}
          defaultValues={getScheduleFormValues(holiday)}
          defaultSelected={request?.userIds ?? []}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
