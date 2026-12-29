import { dayjs } from '@/infra/dayjs'
import { formatCycleTime } from '@/models/shift-pattern/utils'
import type { TReviewJustification } from '@/models/synchronization/types'

export const formatDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const getPunchDate = (datetime: Date): string =>
  dayjs(datetime).format('YYYY-MM-DD')

export const formatTime = (datetime: Date): string =>
  dayjs(datetime).format('HH:mm')

export const formatTimes = (datetimes: Date[]): string =>
  new Intl.ListFormat('pt-BR').format(datetimes.map((time) => formatTime(time)))

export const formatCount = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

export const formatJustification = ({
  typeName,
  startDate,
  endDate,
  startTime,
  endTime,
  previousTimes
}: TReviewJustification): string => {
  const days =
    startDate === endDate
      ? formatDate(startDate)
      : `${formatDate(startDate)} a ${formatDate(endDate)}`
  const day = `${typeName}, ${days}`
  if (startTime === null) return day
  const times = `${formatCycleTime(startTime)} às ${formatCycleTime(endTime)}`
  return previousTimes
    ? `${day}, de ${formatCycleTime(previousTimes.startTime)} às ${formatCycleTime(previousTimes.endTime)} para ${times}`
    : `${day}, ${times}`
}
