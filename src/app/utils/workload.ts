import { minutesToTime } from '@/infra/time'

export const formatBalance = (minutes: number): string => {
  if (minutes === 0) return '00:00'
  return `${minutes > 0 ? '+' : '−'}${minutesToTime(Math.abs(minutes))}`
}
