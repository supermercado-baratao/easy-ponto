'use client'

import { Pencil } from 'lucide-react'
import { useState } from 'react'

import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'

import { RegimeVersionForm } from './regime-version-form'
import type { TRegimeVersionFormValues } from './types'

export const RegimeVersionSheet = ({
  label,
  description = 'Os limites, os descansos e o destino da hora extra do regime de jornada a partir de uma data.',
  triggerId,
  defaultValues,
  percentages
}: {
  // The edit trigger is an icon, so it takes the version in its accessible name
  label?: string
  description?: string
  triggerId?: string
  defaultValues: TRegimeVersionFormValues
  percentages: number[]
}) => {
  const [open, setOpen] = useState(false)
  const title = label ? 'Editar versão' : 'Nova versão'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {label ? (
        <SheetTrigger
          render={
            <IconButton tooltip="Editar" variant="ghost" aria-label={label} />
          }
        >
          <Pencil aria-hidden="true" />
        </SheetTrigger>
      ) : (
        <SheetTrigger render={<Button id={triggerId} variant="outline" />}>
          {title}
        </SheetTrigger>
      )}
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {description} Saiba mais no{' '}
            <GuideLink guide="journeyRegime">
              guia do regime de jornada
            </GuideLink>
            .
          </SheetDescription>
        </SheetHeader>
        <RegimeVersionForm
          defaultValues={defaultValues}
          percentages={percentages}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
