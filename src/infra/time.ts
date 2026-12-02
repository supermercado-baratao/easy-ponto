import { z } from 'zod'

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export const timeSchema = z
  .string()
  .refine((value) => value === '' || TIME_PATTERN.test(value), {
    message: 'Horário deve estar no formato hh:mm'
  })
  .default('')

export const timeToMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export const minutesToTime = (minutes: number): string => {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0')
  return `${hours}:${String(minutes % 60).padStart(2, '0')}`
}

// A weekly duration passes 24 hours, which an input of type time can't hold
const DURATION_PATTERN = /^(\d{1,3}):([0-5]\d)$/

export const durationSchema = (
  max: number,
  maxLabel: string,
  example: string
): z.ZodType<number, string> =>
  z
    .string({ error: 'Informe a duração' })
    .trim()
    .refine((value) => value !== '', {
      message: 'Informe a duração',
      abort: true
    })
    .refine((value) => DURATION_PATTERN.test(value), {
      message: `Informe em horas e minutos, por exemplo ${example}`,
      abort: true
    })
    .transform((value) => {
      const [hours, minutes] = value.split(':').map(Number)
      return hours * 60 + minutes
    })
    .refine((minutes) => minutes > 0, {
      message: 'Informe uma duração maior que zero'
    })
    .refine((minutes) => minutes <= max, {
      message: `Informe no máximo ${maxLabel}`
    })
