import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import type { TRestBalance } from '@/models/absence/utils'
import type { TDailyAttendanceRow } from '@/models/daily-attendance/types'
import type { TPunchRecordHistoryEvent } from '@/models/punch-record/types'

export type TDailyFilters = TUsersFilterValues & {
  date: string
  // The parameter of the count picked, `?estado=`, since `?situacao=` is the employee's status
  attendance: string | null
}

// Only an editor's page reads the history and the days off, which only the day menu shows
export type TDailyRow = TDailyAttendanceRow & {
  // An action may take the row out of the count picked, so it stays mounted, hidden, with the dialog it opened
  hidden: boolean
  punchHistory: TPunchRecordHistoryEvent[]
  restBalance: TRestBalance | null
}
