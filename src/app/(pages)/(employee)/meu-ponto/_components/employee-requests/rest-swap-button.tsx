'use client'

import { CalendarSync } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'

import { RestSwapDialog } from './rest-swap-dialog'

// Only the menu of a day off still to come had the swap, and nobody found it there (#361)
export const RestSwapButton = ({
  restDates,
  newRestDates
}: {
  restDates: string[]
  newRestDates: string[]
}) => {
  const [open, setOpen] = useState(false)
  const [openCount, setOpenCount] = useState(0)
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpenCount((count) => count + 1)
          setOpen(true)
        }}
      >
        <CalendarSync aria-hidden="true" />
        Solicitar troca de folga
      </Button>
      {openCount > 0 && (
        <RestSwapDialog
          key={openCount}
          open={open}
          onOpenChange={setOpen}
          restDates={restDates}
          newRestDates={newRestDates}
        />
      )}
    </>
  )
}
