'use client'

import { useRef, useState } from 'react'

import { MissingRecord } from '@/app/components/blocks/missing-record'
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
import type { JustificationType } from '@/infra/database/types'

import { RegisterForm } from './register-form'
import type { TRegisterFormValues } from './types'

export const RegisterSheet = ({
  focusAfterRegisterId,
  registered,
  label,
  description,
  types,
  defaultValues
}: {
  focusAfterRegisterId: string
  registered: boolean
  label: string
  description: string
  types: JustificationType[]
  defaultValues: TRegisterFormValues
}) => {
  const [open, setOpen] = useState(false)
  const hasRegistered = useRef(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {!registered && (
        <SheetTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              aria-label={`Registrar as férias ${label}`}
            />
          }
        >
          Registrar
        </SheetTrigger>
      )}
      <SheetContent
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        // The trigger is gone once the vacation is registered, so the focus would fall back to the body
        finalFocus={() =>
          hasRegistered.current
            ? document.querySelector<HTMLElement>(`#${focusAfterRegisterId}`)
            : true
        }
      >
        <SheetHeader>
          <SheetTitle>Registrar férias</SheetTitle>
          <SheetDescription>
            {description}. As férias viram uma justificativa nos registros de
            ponto.
          </SheetDescription>
        </SheetHeader>
        {types.length > 0 ? (
          <RegisterForm
            types={types}
            defaultValues={defaultValues}
            onSaved={() => {
              hasRegistered.current = true
              setOpen(false)
            }}
          />
        ) : (
          <MissingRecord
            message="As férias são registradas com um tipo de justificativa, e nenhum foi cadastrado."
            linkLabel="Cadastrar tipo de justificativa"
            href={getCreateHref('/tipos-de-justificativa')}
            className="px-4"
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
