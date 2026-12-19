'use client'

import { UsersRound } from 'lucide-react'
import { useState } from 'react'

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
import type {
  JobFunction,
  TShiftPatternWithVersions,
  UserGroup
} from '@/infra/database/types'

import { LinkEmployeesForm } from './link-employees-form'

export const LinkEmployeesSheet = ({
  shiftPattern,
  users,
  positions,
  groups,
  jobFunctions,
  today
}: {
  shiftPattern: TShiftPatternWithVersions
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  today: string
}) => {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Vincular funcionários a ${shiftPattern.name}`}
          />
        }
      >
        <UsersRound aria-hidden="true" />
        Vincular funcionários
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Vincular funcionários</SheetTitle>
          <SheetDescription>
            {`Cada funcionário marcado passa a seguir ${shiftPattern.name} a partir do mesmo dia, cada um no seu dia do ciclo. Se algum for recusado, nenhum vínculo é salvo.`}
          </SheetDescription>
        </SheetHeader>
        <LinkEmployeesForm
          shiftPattern={shiftPattern}
          users={users}
          positions={positions}
          groups={groups}
          jobFunctions={jobFunctions}
          today={today}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
