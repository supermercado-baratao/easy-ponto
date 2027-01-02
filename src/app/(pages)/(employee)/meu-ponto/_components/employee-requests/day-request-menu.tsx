'use client'

import { Ellipsis } from 'lucide-react'
import { useState } from 'react'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import { dayjs } from '@/infra/dayjs'

import { AbsenceJustificationDialog } from './absence-justification-dialog'
import { PunchInclusionDialog } from './punch-inclusion-dialog'
import { RestSwapDialog } from './rest-swap-dialog'
import type { TRequestJustificationType, TRequestPunchReason } from './types'

const getTriggerId = (date: string): string => `day-request-${date}`

export const DayRequestMenu = ({
  date,
  reasons,
  types,
  newRestDates
}: {
  date: string
  // Empty on a day still to come, which has no punch to include
  reasons: TRequestPunchReason[]
  types: TRequestJustificationType[]
  // Only a day off still to come that may become a workday gets the days it may be swapped for (#228)
  newRestDates: string[] | null
}) => {
  const [punchOpen, setPunchOpen] = useState(false)
  const [punchCount, setPunchCount] = useState(0)
  const [absenceOpen, setAbsenceOpen] = useState(false)
  const [absenceCount, setAbsenceCount] = useState(0)
  const [swapOpen, setSwapOpen] = useState(false)
  const [swapCount, setSwapCount] = useState(0)
  const triggerId = getTriggerId(date)
  const finalFocus = (): HTMLElement | null =>
    document.querySelector<HTMLElement>(`#${triggerId}`)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={triggerId}
          render={
            <IconButton
              tooltip="Solicitações"
              variant="ghost"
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
          {newRestDates && (
            <DropdownMenuItem
              onClick={() => {
                setSwapCount((count) => count + 1)
                setSwapOpen(true)
              }}
            >
              Solicitar troca de folga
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
      {newRestDates && swapCount > 0 && (
        <RestSwapDialog
          key={swapCount}
          open={swapOpen}
          onOpenChange={setSwapOpen}
          restDates={[date]}
          newRestDates={newRestDates}
          finalFocus={finalFocus}
        />
      )}
    </>
  )
}
