'use client'

import { Pencil } from 'lucide-react'
import { useState } from 'react'

import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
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
  devices,
  deviceIds,
  defaultValues
}: {
  name: string
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  devices: TDeviceOption[]
  deviceIds: string[]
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
            onDevice={deviceIds.length > 0}
            defaultValues={defaultValues}
            onSaved={() => setOpen(false)}
            onRemoveFromDevice={() => setConfirmingRemoval(true)}
          />
        </SheetContent>
      </Sheet>
      <RemoveFromDeviceDialog
        id={defaultValues.id ?? ''}
        name={name}
        devices={devices}
        deviceIds={deviceIds}
        open={confirmingRemoval}
        onOpenChange={setConfirmingRemoval}
      />
    </>
  )
}
