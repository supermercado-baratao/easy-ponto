'use client'

import Link from 'next/link'
import { useState } from 'react'

import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { Button, buttonVariants } from '@/app/components/ui/shadcn/button'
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
  JustificationType,
  UserGroup
} from '@/infra/database/types'

import { BulkJustificationForm } from './bulk-justification-form'
import type { TBulkJustificationFormValues } from './types'

const NO_FILTERS: TUsersFilterValues = {
  name: '',
  position: null,
  status: null,
  contractType: null,
  group: null,
  jobFunction: null
}

export const BulkJustificationSheet = ({
  users,
  positions,
  groups,
  jobFunctions,
  types,
  defaultFilters = NO_FILTERS,
  defaultValues = {}
}: {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  types: JustificationType[]
  defaultFilters?: TUsersFilterValues
  defaultValues?: TBulkJustificationFormValues
}) => {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" />}>
        Justificar vários
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Justificar vários funcionários</SheetTitle>
          <SheetDescription>
            A mesma justificativa para cada funcionário marcado. Quem já tem uma
            justificativa nessas datas fica de fora, e a prévia mostra quem são
            antes de salvar.
          </SheetDescription>
        </SheetHeader>
        {types.length > 0 ? (
          <BulkJustificationForm
            users={users}
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            types={types}
            defaultFilters={defaultFilters}
            defaultValues={defaultValues}
            onSaved={() => setOpen(false)}
          />
        ) : (
          <div className="flex flex-col items-start gap-3 px-4 text-sm">
            <p className="text-muted-foreground">
              Nenhum tipo de justificativa foi cadastrado.
            </p>
            <Link
              href="/tipos-de-justificativa"
              className={buttonVariants({ variant: 'outline' })}
            >
              Ir para Tipos de Justificativa
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
