'use client'

import { type ReactNode, useId, useState } from 'react'

import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'

// Most justifications cover the whole day, so the times only show when asked for (#361). Hidden, they leave the
// form, which is how the model reads a whole day
export const JustificationTimes = ({
  defaultOpen,
  children
}: {
  defaultOpen: boolean
  children: ReactNode
}) => {
  const id = useId()
  const [open, setOpen] = useState(defaultOpen)
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">Horário</legend>
      <div className="flex items-center gap-2">
        <Checkbox id={id} checked={open} onCheckedChange={setOpen} />
        <Label htmlFor={id}>Só parte do dia</Label>
      </div>
      {open && <div className="grid grid-cols-2 gap-x-2">{children}</div>}
    </fieldset>
  )
}
