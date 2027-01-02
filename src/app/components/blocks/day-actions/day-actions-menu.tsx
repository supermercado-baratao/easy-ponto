'use client'

import {
  CalendarCheck,
  CalendarSync,
  Clock,
  Ellipsis,
  FilePenLine,
  Pencil,
  Trash2,
  TreePalm
} from 'lucide-react'
import { Fragment, useState, useTransition } from 'react'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import {
  getJustificationLabel,
  getJustificationShortLabel
} from '@/app/utils/justification'
import type {
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TRestBalance } from '@/models/absence/utils'
import type { TRestSwapAdjustment } from '@/models/employee-request/types'
import type { TPunchRecordHistoryEvent } from '@/models/punch-record/types'

import { AbsenceRestDialog } from './absence-rest/absence-rest-dialog'
import { ExceptionAbsenceMenuItem } from './exception-absence/exception-absence-menu-item'
import { useJustificationActions } from './justification/justification-provider'
import { PunchRecordsSheet } from './punch-record/punch-records-sheet'
import type { TPunchReasonOption } from './punch-record/types'
import { RestSwapDialog } from './rest-swap/rest-swap-dialog'
import { SalaryAbsenceMenuItem } from './salary-absence/salary-absence-menu-item'
import { RemoveScheduleAcceptanceMenuItem } from './schedule-acceptance/remove-schedule-acceptance-menu-item'
import { ScheduleAcceptanceDialog } from './schedule-acceptance/schedule-acceptance-dialog'
import { UngrantedBreakMenuItem } from './ungranted-break/ungranted-break-menu-item'
import {
  getDayActionsFinalFocus,
  getDayActionsId,
  type TBreakAction,
  type TExceptionAction,
  type TSalaryAction,
  type TScheduleAction
} from './utils'

export const DayActionsMenu = ({
  userId,
  userName,
  date,
  justifications,
  punchRecords,
  punchReasons,
  punchHistory,
  breakAction,
  exceptionAction,
  salaryAction,
  scheduleAction,
  restBalance,
  restSwap = null,
  triggerSubject
}: {
  userId: string
  userName: string
  date: string
  justifications: TJustificationWithType[]
  // The day's punches with the disregarded ones, which the editor may restore
  punchRecords: PunchRecord[]
  punchReasons: TPunchReasonOption[]
  punchHistory: TPunchRecordHistoryEvent[]
  // Only a day with a pre-assigned break gets an action
  breakAction: TBreakAction | null
  // Only a day without punches under the records by exception gets an action
  exceptionAction: TExceptionAction | null
  // Only an absence sent to the hours bank, or one already discounted from the salary, gets an action
  salaryAction: TSalaryAction | null
  // Only a day with punches out of the schedule, or one already accepted, gets an action
  scheduleAction: TScheduleAction | null
  // Only an absence a day off may replace, in a month with one still to come, gets the balance, so the menu
  // offers the swap only then
  restBalance: TRestBalance | null
  // The day of a rest swap the employee asked for, only on /registros-de-ponto (#228)
  restSwap?: TRestSwapAdjustment | null
  // /ponto-diario lists the same date for several employees, so it names the employee instead of the date
  triggerSubject?: string
}) => {
  const { openForm, openRemoval } = useJustificationActions()
  const [restOpen, setRestOpen] = useState(false)
  // Using the day off turns the absence into a day off, so the refreshed page brings no balance: the
  // dialog keeps the one it opened with to show the result and return the focus
  const [openedBalance, setOpenedBalance] = useState<TRestBalance | null>(null)
  const [openCount, setOpenCount] = useState(0)
  const [punchesOpen, setPunchesOpen] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  // Accepting refreshes the page, which turns the day into an accepted one or takes its action away, so the
  // dialog keeps the note it opened with (undefined while it never opened)
  const [openedNote, setOpenedNote] = useState<string | null>()
  const [scheduleCount, setScheduleCount] = useState(0)
  const [swapOpen, setSwapOpen] = useState(false)
  // The menu unmounts its items when it closes, so the pending state stays here (#180)
  const [pending, startTransition] = useTransition()
  const triggerId = getDayActionsId(userId, date)
  const user = { id: userId, name: userName }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={triggerId}
          render={
            <IconButton
              tooltip="Ações"
              variant="ghost"
              disabled={pending}
              focusableWhenDisabled
              aria-label={`Ações de ${triggerSubject ?? dayjs(date).format('DD/MM/YYYY')}`}
            />
          }
        >
          <Ellipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => setPunchesOpen(true)}>
            <Clock aria-hidden="true" />
            Tratar batidas
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openForm({ user, date })}>
            <FilePenLine aria-hidden="true" />
            Justificar
          </DropdownMenuItem>
          {breakAction && (
            <UngrantedBreakMenuItem
              userId={userId}
              date={date}
              action={breakAction}
              startTransition={startTransition}
            />
          )}
          {exceptionAction && (
            <ExceptionAbsenceMenuItem
              userId={userId}
              date={date}
              action={exceptionAction}
              startTransition={startTransition}
            />
          )}
          {salaryAction && (
            <SalaryAbsenceMenuItem
              userId={userId}
              date={date}
              action={salaryAction}
              startTransition={startTransition}
            />
          )}
          {scheduleAction && (
            <DropdownMenuItem
              onClick={() => {
                setOpenedNote(
                  scheduleAction.accepted ? (scheduleAction.note ?? '') : null
                )
                setScheduleCount((count) => count + 1)
                setScheduleOpen(true)
              }}
            >
              <CalendarCheck aria-hidden="true" />
              {scheduleAction.accepted
                ? 'Editar horário aceito'
                : 'Aceitar horário do dia'}
            </DropdownMenuItem>
          )}
          {scheduleAction?.accepted && (
            <RemoveScheduleAcceptanceMenuItem
              userId={userId}
              date={date}
              startTransition={startTransition}
            />
          )}
          {restBalance && (
            <DropdownMenuItem
              onClick={() => {
                setOpenedBalance(restBalance)
                setOpenCount((count) => count + 1)
                setRestOpen(true)
              }}
            >
              <TreePalm aria-hidden="true" />
              Usar uma folga
            </DropdownMenuItem>
          )}
          {restSwap && (
            <DropdownMenuItem onClick={() => setSwapOpen(true)}>
              <CalendarSync aria-hidden="true" />
              Ver troca de folga
            </DropdownMenuItem>
          )}
          {justifications.map((justification) => {
            const label = getJustificationShortLabel(justification)
            return (
              <Fragment key={justification.id}>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="sr-only">
                    {getJustificationLabel(justification)}
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => openForm({ user, date, justification })}
                  >
                    <Pencil aria-hidden="true" />
                    Editar {label}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => openRemoval({ user, date, justification })}
                  >
                    <Trash2 aria-hidden="true" />
                    Remover {label}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </Fragment>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <PunchRecordsSheet
        open={punchesOpen}
        onOpenChange={setPunchesOpen}
        userId={userId}
        userName={userName}
        date={date}
        records={punchRecords}
        reasons={punchReasons}
        history={punchHistory}
        finalFocus={() => getDayActionsFinalFocus(userId, date)}
      />
      {openedNote !== undefined && (
        <ScheduleAcceptanceDialog
          key={scheduleCount}
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          userId={userId}
          date={date}
          note={openedNote}
          finalFocus={() => getDayActionsFinalFocus(userId, date)}
        />
      )}
      {restSwap && (
        <RestSwapDialog
          open={swapOpen}
          onOpenChange={setSwapOpen}
          userId={userId}
          userName={userName}
          restSwap={restSwap}
          finalFocus={() => getDayActionsFinalFocus(userId, date)}
        />
      )}
      {openedBalance && (
        <AbsenceRestDialog
          key={openCount}
          open={restOpen}
          onOpenChange={setRestOpen}
          userId={userId}
          date={date}
          balance={openedBalance}
          finalFocus={() => getDayActionsFinalFocus(userId, date)}
        />
      )}
    </>
  )
}
