import type { z } from 'zod'

import type {
  TCodeResolutions,
  TMotiveResolutions
} from '@/models/synchronization/types'

export const RESOLUTIONS_FIELD = 'resolutions'

export const MOTIVE_RESOLUTIONS_FIELD = 'motiveResolutions'

const parseJson = <T>(value: FormDataEntryValue | null): T | undefined =>
  typeof value === 'string' ? (JSON.parse(value) as T) : undefined

export const parseCodeResolutions = (
  value: FormDataEntryValue | null
): TCodeResolutions | undefined => parseJson(value)

export const parseMotiveResolutions = (
  value: FormDataEntryValue | null
): TMotiveResolutions | undefined => parseJson(value)

export const getMotiveErrorKey = (treatment: string, key: string): string =>
  `${treatment}|${key}`

// The errors of a code take its name as the key and the ones of a motive its treatment and key, as the
// dialog shows them
export const parseImportResolutionErrors = (
  error: z.ZodError
): Record<string, string> | null => {
  const fields = new Set([RESOLUTIONS_FIELD, MOTIVE_RESOLUTIONS_FIELD])
  if (error.issues.some(({ path }) => !fields.has(String(path[0])))) {
    return null
  }
  const errors: Record<string, string> = {}
  for (const { path, message } of error.issues) {
    const key =
      path[0] === RESOLUTIONS_FIELD
        ? String(path[1])
        : getMotiveErrorKey(String(path[1]), String(path[2]))
    errors[key] ??= message
  }
  return errors
}
