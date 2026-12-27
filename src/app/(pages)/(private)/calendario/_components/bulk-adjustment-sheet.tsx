'use client'

import { useState } from 'react'

import { BulkAdjustmentForm } from '@/app/components/blocks/bulk-adjustment/bulk-adjustment-form'
import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import type { TSheetUser } from '@/app/utils/sheet-users'
import type { JobFunction, UserGroup } from '@/infra/database/types'

export const BulkAdjustmentSheet = ({
  users,
  positions,
  groups,
  jobFunctions,
  defaultFilters
}: {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  defaultFilters: TUsersFilterValues
}) => {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" />}>
        Ajustar vários
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Ajustar o dia de vários funcionários</SheetTitle>
          <SheetDescription>
            O mesmo ajuste para cada funcionário marcado, como o domingo em que
            a empresa abre. Quem já tem um ajuste nesse dia fica de fora, e a
            prévia mostra quem são antes de salvar.
          </SheetDescription>
        </SheetHeader>
        <BulkAdjustmentForm
          users={users}
          positions={positions}
          groups={groups}
          jobFunctions={jobFunctions}
          defaultFilters={defaultFilters}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
