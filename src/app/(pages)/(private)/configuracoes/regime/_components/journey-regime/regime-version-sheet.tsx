'use client'

import { Pencil } from 'lucide-react'
import { type ComponentProps, useState } from 'react'
import { toast } from 'sonner'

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
import type { TRegimeVersionFormValues, TRegimeVersionOption } from './types'

// What tells one version from the other, so a copy never brings them (#361)
const OWN_FIELDS = [
  'startDate',
  'dailyLimit',
  'weeklyLimit',
  'weeklyLimitMode',
  'weeklyRests',
  'weeklyRestMode',
  'sundayRestInterval',
  'womenSundayRestInterval'
] as const

const RegimeVersionEditor = ({
  defaultValues,
  ...props
}: Omit<ComponentProps<typeof RegimeVersionForm>, 'onCopy'>) => {
  const [values, setValues] = useState(defaultValues)
  const [copyCount, setCopyCount] = useState(0)
  return (
    <RegimeVersionForm
      // Mounted again, so every field starts from the copied values
      key={copyCount}
      {...props}
      defaultValues={values}
      onCopy={(source, form) => {
        const own = Object.fromEntries(
          OWN_FIELDS.map((field) => [field, String(form.get(field) ?? '')])
        )
        setValues({ ...source, ...own, id: defaultValues.id })
        setCopyCount((count) => count + 1)
        toast.success('Versão copiada. Confira e salve.')
      }}
    />
  )
}

export const RegimeVersionSheet = ({
  label,
  description = 'Os limites, os descansos e o destino da hora extra do regime de jornada a partir de uma data.',
  triggerId,
  defaultValues,
  percentages,
  otherVersions
}: {
  // The edit trigger is an icon, so it takes the version in its accessible name
  label?: string
  description?: string
  triggerId?: string
  defaultValues: TRegimeVersionFormValues
  percentages: number[]
  otherVersions: TRegimeVersionOption[]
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
        <RegimeVersionEditor
          defaultValues={defaultValues}
          otherVersions={otherVersions.filter(
            ({ values }) => values.id !== defaultValues.id
          )}
          percentages={percentages}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
