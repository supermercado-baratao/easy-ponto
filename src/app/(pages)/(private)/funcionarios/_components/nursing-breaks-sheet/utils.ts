import type { NursingBreakPeriod } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

export const formatNursingPeriod = ({
  startDate,
  endDate
}: Pick<NursingBreakPeriod, 'startDate' | 'endDate'>): string =>
  `de ${formatDate(startDate)} a ${formatDate(endDate)}`

export const formatBreakTimes = ({
  breakTimes
}: Pick<NursingBreakPeriod, 'breakTimes'>): string =>
  breakTimes.map((time) => minutesToTime(time)).join(' e ')
