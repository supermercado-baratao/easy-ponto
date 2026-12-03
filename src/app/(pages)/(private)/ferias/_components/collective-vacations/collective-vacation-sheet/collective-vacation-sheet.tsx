'use client'

import { Pencil } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'

import { Button, buttonVariants } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import type { JustificationType, UserGroup } from '@/infra/database/types'
import {
  MAX_COLLECTIVE_VACATIONS,
  MIN_COLLECTIVE_DAYS
} from '@/models/collective-vacation/utils'

import { PLAN_COLLECTIVE_VACATION_BUTTON_ID } from '../utils'
import { CollectiveVacationForm } from './collective-vacation-form'
import type { TCollectiveVacationFormValues } from './types'

export const CollectiveVacationSheet = ({
  label,
  groups,
  types,
  defaultValues
}: {
  label?: string
  groups: UserGroup[]
  types: JustificationType[]
  defaultValues: TCollectiveVacationFormValues
}) => {
  const [open, setOpen] = useState(false)
  const hasSaved = useRef(false)
  const editing = !!defaultValues.id
  const title = editing
    ? 'Editar férias coletivas'
    : 'Planejar férias coletivas'

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) hasSaved.current = false
        setOpen(nextOpen)
      }}
    >
      {editing ? (
        <SheetTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Editar as férias coletivas ${label}`}
            />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger
          id={PLAN_COLLECTIVE_VACATION_BUTTON_ID}
          render={<Button variant="outline" />}
        >
          {title}
        </SheetTrigger>
      )}
      <SheetContent
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
        // New dates may take the row, and its trigger, to another year
        finalFocus={() =>
          hasSaved.current
            ? document.querySelector<HTMLElement>(
                `#${PLAN_COLLECTIVE_VACATION_BUTTON_ID}`
              )
            : true
        }
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            Até {MAX_COLLECTIVE_VACATIONS} por ano para cada funcionário, de
            pelo menos {MIN_COLLECTIVE_DAYS} dias cada uma (CLT, art. 139).
            Salvar já registra as férias e as licenças como justificativas
            {editing ? ' e substitui as que estas férias criaram' : ''}.
          </SheetDescription>
        </SheetHeader>
        {types.length > 0 ? (
          <CollectiveVacationForm
            groups={groups}
            types={types}
            defaultValues={defaultValues}
            onSaved={() => {
              hasSaved.current = true
              setOpen(false)
            }}
          />
        ) : (
          <div className="flex flex-col items-start gap-3 px-4 text-sm">
            <p className="text-muted-foreground">
              Nenhum tipo de justificativa que abona foi cadastrado. Cadastre o
              tipo das férias para planejá-las.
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
