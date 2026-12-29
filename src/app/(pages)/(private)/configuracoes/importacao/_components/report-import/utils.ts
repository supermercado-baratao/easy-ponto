import { dayjs } from '@/infra/dayjs'

export const formatDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const formatCount = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`
