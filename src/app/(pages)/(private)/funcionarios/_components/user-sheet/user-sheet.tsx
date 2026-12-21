'use client'

import { Pencil } from 'lucide-react'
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
import type { JobFunction, UserGroup } from '@/infra/database/types'

import { RemoveFromDeviceDialog } from '../device-dialog/remove-from-device-dialog'
import type { TUserFormValues } from './types'
import { UserForm } from './user-form'

export const UserSheet = ({
  name,
  groups,
  jobFunctions,
  onDevice,
  defaultValues
}: {
  name: string
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  onDevice: boolean
  defaultValues: TUserFormValues
}) => {
  const [open, setOpen] = useState(false)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          render={
            <IconButton
              tooltip="Editar"
              variant="ghost"
              aria-label={`Editar ${name}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Editar funcionário</SheetTitle>
            <SheetDescription>{name}</SheetDescription>
          </SheetHeader>
          <UserForm
            groups={groups}
            jobFunctions={jobFunctions}
            onDevice={onDevice}
            defaultValues={defaultValues}
            onSaved={() => setOpen(false)}
            onRemoveFromDevice={() => setConfirmingRemoval(true)}
          />
        </SheetContent>
      </Sheet>
      <RemoveFromDeviceDialog
        id={defaultValues.id ?? ''}
        name={name}
        open={confirmingRemoval}
        onOpenChange={setConfirmingRemoval}
      />
    </>
  )
}
