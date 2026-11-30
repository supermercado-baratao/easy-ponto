import { dayjs } from '@/infra/dayjs'
import type { TAcquisitionPeriod } from '@/models/vacation-plan/types'

export const getMonthLabel = (month: number): string => {
  const label = dayjs(`2000-${String(month).padStart(2, '0')}-01`).format(
    'MMMM'
  )
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1)
}

export const formatDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const getAcquisitionLabel = ({
  start,
  end
}: Pick<TAcquisitionPeriod, 'start' | 'end'>): string =>
  `${formatDate(start)} a ${formatDate(end)}`
