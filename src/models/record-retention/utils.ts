import type { User } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

// A claim reaches the 5 years before it is filed, and may be filed up to 2 years after the contract ends
// (CF/88, art. 7º, XXIX), so 5 years after the end keep every record a claim can reach. The FGTS and the
// INSS also look 5 years back. The accountant still has to confirm it (#170, #171)
export const RECORD_RETENTION_YEARS = 5

const DATE_FORMAT = 'YYYY-MM-DD'

const sortDates = (dates: (string | null)[]): string[] =>
  dates.filter((date) => date !== null).toSorted((a, b) => a.localeCompare(b))

const maxDate = (dates: (string | null)[]): string | null =>
  sortDates(dates).at(-1) ?? null

const minDate = (dates: (string | null)[]): string | null =>
  sortDates(dates).at(0) ?? null

// The former employees saved from the AFD have no dismissal date, so their last punch ends the contract (#30)
export const getRetentionEndDate = ({
  dismissalDate,
  lastPunchDate
}: {
  dismissalDate: string | null
  lastPunchDate: string | null
}): string | null => {
  const end = maxDate([dismissalDate, lastPunchDate])
  return end === null
    ? null
    : dayjs(end).add(RECORD_RETENTION_YEARS, 'year').format(DATE_FORMAT)
}

export const canDiscard = ({
  status,
  retentionEndDate,
  today
}: Pick<User, 'status'> & {
  retentionEndDate: string | null
  today: string
}): boolean =>
  status === 'dismissed' &&
  retentionEndDate !== null &&
  today > retentionEndDate

// One Espelho de Ponto per calendar year, so a long history never renders as a single document
export const getExportPeriods = (
  dates: (string | null)[]
): { initialDate: string; finalDate: string }[] => {
  const first = minDate(dates)
  const last = maxDate(dates)
  if (first === null || last === null) return []
  const firstYear = dayjs(first).year()
  return Array.from(
    { length: dayjs(last).year() - firstYear + 1 },
    (_, index) => {
      const year = firstYear + index
      return {
        initialDate: maxDate([`${year}-01-01`, first])!,
        finalDate: minDate([`${year}-12-31`, last])!
      }
    }
  )
}
