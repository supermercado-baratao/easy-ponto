import type { z } from 'zod'

import type {
  TCodeResolutions,
  TMotiveResolutions,
  TScheduleChoice
} from '@/models/synchronization/types'

export const RESOLUTIONS_FIELD = 'resolutions'

export const MOTIVE_RESOLUTIONS_FIELD = 'motiveResolutions'

export const SCHEDULE_CHOICES_FIELD = 'scheduleChoices'

export const REVIEW_TOKEN_FIELD = 'reviewToken'

const parseJson = <T>(value: FormDataEntryValue | null): T | undefined =>
  typeof value === 'string' ? (JSON.parse(value) as T) : undefined

export const parseCodeResolutions = (
  value: FormDataEntryValue | null
): TCodeResolutions | undefined => parseJson(value)

export const parseMotiveResolutions = (
  value: FormDataEntryValue | null
): TMotiveResolutions | undefined => parseJson(value)

export const parseScheduleChoices = (
  value: FormDataEntryValue | null
): Record<string, TScheduleChoice> | undefined => parseJson(value)

export const getMotiveErrorKey = (treatment: string, key: string): string =>
  `${treatment}|${key}`

export const getHolidayErrorKey = (date: string): string => `holiday|${date}`

export const getScheduleErrorKey = (userId: string, field: string): string =>
  `schedule|${userId}|${field}`

export const hasScheduleError = (errors: Record<string, string>): boolean =>
  Object.keys(errors).some((key) => key.startsWith('schedule|'))

const ERROR_KEYS: Record<string, (path: string[]) => string> = {
  [RESOLUTIONS_FIELD]: ([code]) => code,
  [MOTIVE_RESOLUTIONS_FIELD]: ([treatment, key]) =>
    getMotiveErrorKey(treatment, key),
  [SCHEDULE_CHOICES_FIELD]: ([userId, field]) =>
    getScheduleErrorKey(userId, field)
}

// Each error takes the key of the field that shows it: the code, the motive with its treatment or the employee
// with the field of the link
export const parseImportResolutionErrors = (
  error: z.ZodError
): Record<string, string> | null => {
  const errors: Record<string, string> = {}
  for (const { path, message } of error.issues) {
    const [field, ...rest] = path.map(String)
    const getKey = ERROR_KEYS[field]
    if (!getKey) return null
    errors[getKey(rest)] ??= message
  }
  return errors
}
