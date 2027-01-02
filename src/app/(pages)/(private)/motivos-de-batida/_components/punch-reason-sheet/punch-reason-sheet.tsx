'use client'

import { Pencil } from 'lucide-react'

import { PunchReasonForm } from '@/app/components/blocks/punch-reason-form/punch-reason-form'
import type { TPunchReasonFormValues } from '@/app/components/blocks/punch-reason-form/types'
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
import { useCreateSheet } from '@/app/hooks/use-create-sheet'
import type { PunchReason } from '@/infra/database/types'

import { CREATE_REASON_BUTTON_ID } from '../utils'

export const PunchReasonSheet = ({
  reason,
  defaultValues,
  otherNames,
  defaultOpen = false
}: {
  reason?: PunchReason
  defaultValues: TPunchReasonFormValues
  otherNames: string[]
  defaultOpen?: boolean
}) => {
  const [open, setOpen] = useCreateSheet(defaultOpen)
  const title = reason ? 'Editar motivo' : 'Cadastrar motivo'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {reason ? (
        <SheetTrigger
          render={
            <IconButton
              tooltip="Editar"
              variant="ghost"
              aria-label={`Editar ${reason.name}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger
          id={CREATE_REASON_BUTTON_ID}
          render={<Button variant="outline" />}
        >
          {title}
        </SheetTrigger>
      )}
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {reason
              ? reason.name
              : 'O motivo aparece na lista ao incluir ou desconsiderar uma batida.'}
          </SheetDescription>
        </SheetHeader>
        <PunchReasonForm
          defaultValues={defaultValues}
          otherNames={otherNames}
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
