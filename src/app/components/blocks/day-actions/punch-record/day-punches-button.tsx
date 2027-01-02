'use client'

import { type ReactNode, useState } from 'react'

import type { PunchRecord } from '@/infra/database/types'
import type { TPunchRecordHistoryEvent } from '@/models/punch-record/types'

import { getDayActionsFinalFocus } from '../utils'
import { PunchRecordsSheet } from './punch-records-sheet'
import type { TPunchReasonOption } from './types'

// People click the punches to treat them, before they find the day menu (#361)
export const DayPunchesButton = ({
  userId,
  userName,
  date,
  punchRecords,
  punchReasons,
  punchHistory,
  label,
  children
}: {
  userId: string
  userName: string
  date: string
  punchRecords: PunchRecord[]
  punchReasons: TPunchReasonOption[]
  punchHistory: TPunchRecordHistoryEvent[]
  label: string
  children: ReactNode
}) => {
  const [open, setOpen] = useState(false)
  // Every day of the table has the button, so its panel only mounts once it opens
  const [opened, setOpened] = useState(false)
  return (
    <div>
      {/* The button covers the content instead of wrapping it, since a button can't hold a list */}
      <div className="relative w-fit rounded-md">
        {children}
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          className="absolute -inset-x-1.5 -inset-y-1 cursor-pointer rounded-md outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => {
            setOpened(true)
            setOpen(true)
          }}
        />
      </div>
      {opened && (
        <PunchRecordsSheet
          open={open}
          onOpenChange={setOpen}
          userId={userId}
          userName={userName}
          date={date}
          records={punchRecords}
          reasons={punchReasons}
          history={punchHistory}
          finalFocus={() => getDayActionsFinalFocus(userId, date)}
        />
      )}
    </div>
  )
}
