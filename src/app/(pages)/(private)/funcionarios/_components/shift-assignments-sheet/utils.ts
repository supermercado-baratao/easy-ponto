import type { ShiftAssignment } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

export const formatAssignmentPeriod = ({
  startDate,
  endDate
}: Pick<ShiftAssignment, 'startDate' | 'endDate'>): string =>
  endDate
    ? `De ${formatDate(startDate)} a ${formatDate(endDate)}`
    : `Desde ${formatDate(startDate)}`
