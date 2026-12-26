'use client'

import { useState } from 'react'

import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import type { OvertimeBand } from '@/infra/database/types'

import { OvertimeBandsForm } from './overtime-bands-form'

export const OvertimeBandsSheet = ({
  overtimeBands
}: {
  overtimeBands: OvertimeBand[]
}) => {
  const [open, setOpen] = useState(false)
  const label =
    overtimeBands.length > 0 ? 'Editar adicionais' : 'Definir adicionais'

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" />}>{label}</SheetTrigger>
      <SheetContent
        // The description links to the guide, which would otherwise take the focus from the first field
        initialFocus={() =>
          document.querySelector<HTMLElement>('#overtime-bands-form input')
        }
        className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
      >
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
          <SheetDescription>
            Divida o adicional em faixas quando ele muda com as horas extras do
            dia, como as 2 primeiras a 50% e as demais a 100%.{' '}
            {overtimeBands.length === 0 &&
              'Os valores sugeridos são os mínimos da lei para a empresa sem convenção: confira os da convenção ou do acordo coletivo da empresa antes de salvar. '}
            Saiba mais no{' '}
            <GuideLink guide="overtimeBands">
              guia dos adicionais de hora extra
            </GuideLink>
            .
          </SheetDescription>
        </SheetHeader>
        <OvertimeBandsForm
          overtimeBands={overtimeBands}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
