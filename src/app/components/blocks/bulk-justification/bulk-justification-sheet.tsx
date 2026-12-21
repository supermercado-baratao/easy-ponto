'use client'

import { useState } from 'react'

import { MissingRecord } from '@/app/components/blocks/missing-record'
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
import { getCreateHref } from '@/app/utils/create-link'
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
          <MissingRecord
            message="Nenhum tipo de justificativa cadastrado."
            linkLabel="Cadastrar tipo de justificativa"
            href={getCreateHref('/tipos-de-justificativa')}
            className="px-4"
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
