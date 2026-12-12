'use client'

import { Ellipsis } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import { dayjs } from '@/infra/dayjs'

import { AbsenceJustificationDialog } from './absence-justification-dialog'
import { PunchInclusionDialog } from './punch-inclusion-dialog'
import type { TRequestJustificationType, TRequestPunchReason } from './types'

const getTriggerId = (date: string): string => `day-request-${date}`

export const DayRequestMenu = ({
  date,
  reasons,
  types
}: {
  date: string
  // Empty on a day still to come, which has no punch to include
  reasons: TRequestPunchReason[]
  types: TRequestJustificationType[]
}) => {
  const [punchOpen, setPunchOpen] = useState(false)
  const [punchCount, setPunchCount] = useState(0)
  const [absenceOpen, setAbsenceOpen] = useState(false)
  const [absenceCount, setAbsenceCount] = useState(0)
  const triggerId = getTriggerId(date)
  const finalFocus = (): HTMLElement | null =>
    document.querySelector<HTMLElement>(`#${triggerId}`)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={triggerId}
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Solicitações de ${dayjs(date).format('DD/MM/YYYY')}`}
            />
          }
        >
          <Ellipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {reasons.length > 0 && (
            <DropdownMenuItem
              onClick={() => {
                setPunchCount((count) => count + 1)
                setPunchOpen(true)
              }}
            >
              Solicitar inclusão de batida
            </DropdownMenuItem>
          )}
          {types.length > 0 && (
            <DropdownMenuItem
              onClick={() => {
                setAbsenceCount((count) => count + 1)
                setAbsenceOpen(true)
              }}
            >
              Justificar ausência
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {punchCount > 0 && (
        <PunchInclusionDialog
          // A new form on each opening, so a request sent before leaves nothing typed
          key={punchCount}
          open={punchOpen}
          onOpenChange={setPunchOpen}
          date={date}
          reasons={reasons}
          finalFocus={finalFocus}
        />
      )}
      {absenceCount > 0 && (
        <AbsenceJustificationDialog
          key={absenceCount}
          open={absenceOpen}
          onOpenChange={setAbsenceOpen}
          date={date}
          types={types}
          finalFocus={finalFocus}
        />
      )}
    </>
  )
}
