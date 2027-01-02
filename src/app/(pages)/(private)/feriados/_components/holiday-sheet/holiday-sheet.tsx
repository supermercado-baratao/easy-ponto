'use client'

import { Pencil } from 'lucide-react'
import { useState } from 'react'

import { HolidayForm } from '@/app/components/blocks/holiday-form/holiday-form'
import type { THolidayFormValues } from '@/app/components/blocks/holiday-form/types'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import type { THolidayInYear } from '@/models/holiday/types'
import { startsBeforeYear } from '@/models/holiday/utils'
import type { THolidaySchedule } from '@/models/journey-regime/utils'

import { getHolidayLabel } from '../utils'

export const HolidaySheet = ({
  year,
  holiday,
  companySchedule,
  defaultValues
}: {
  year: number
  holiday?: THolidayInYear
  companySchedule?: THolidaySchedule
  defaultValues: THolidayFormValues
}) => {
  const [open, setOpen] = useState(false)
  const title = holiday ? 'Editar feriado' : 'Cadastrar feriado'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {holiday ? (
        <SheetTrigger
          render={
            <IconButton
              tooltip="Editar"
              variant="ghost"
              aria-label={`Editar ${getHolidayLabel(holiday)}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger render={<Button variant="outline" />}>
          {title}
        </SheetTrigger>
      )}
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {holiday
              ? getHolidayLabel(holiday)
              : 'Um feriado muda a jornada esperada do dia.'}
          </SheetDescription>
        </SheetHeader>
        <HolidayForm
          year={year}
          splitsFromYear={holiday ? startsBeforeYear(holiday, year) : false}
          companySchedule={companySchedule}
          defaultValues={defaultValues}
          onSaved={() => setOpen(false)}
          className="px-4"
          renderFooter={(submitButton) => (
            <SheetFooter className="flex-row justify-end">
              <SheetClose render={<Button variant="outline" />}>
                Cancelar
              </SheetClose>
              {submitButton}
            </SheetFooter>
          )}
        />
      </SheetContent>
    </Sheet>
  )
}
