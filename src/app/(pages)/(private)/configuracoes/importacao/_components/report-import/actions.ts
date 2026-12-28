'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { pt } from 'zod/locales'

import { toActionError } from '@/entry/action'
import {
  LEFT_OUT_FIELD,
  MOTIVE_RESOLUTIONS_FIELD,
  parseCodeResolutions,
  parseImportResolutionErrors,
  parseLeftOut,
  parseMotiveResolutions,
  parsePunchReasons,
  parseScheduleChoices,
  PUNCH_REASONS_FIELD,
  RESOLUTIONS_FIELD,
  REVIEW_TOKEN_FIELD,
  SCHEDULE_CHOICES_FIELD
} from '@/entry/import-resolutions'
import { requireEditor } from '@/entry/session'
import type { Company } from '@/infra/database/types'
import { ImportReviewOutdatedError } from '@/models/synchronization/errors'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TFileSynchronizationParams } from '@/models/synchronization/types'
import type { TTimeCardReportFormat } from '@/models/time-card-report/types'

import type { TImportFileState, TReviewFileState } from './types'

z.config(pt())

const toParams = (
  formData: FormData,
  company: Company
): Omit<TFileSynchronizationParams, 'actor'> => ({
  file: formData.get('file') as File,
  format: formData.get('format') as TTimeCardReportFormat,
  company,
  resolutions: parseCodeResolutions(formData.get(RESOLUTIONS_FIELD)),
  motiveResolutions: parseMotiveResolutions(
    formData.get(MOTIVE_RESOLUTIONS_FIELD)
  ),
  scheduleChoices: parseScheduleChoices(formData.get(SCHEDULE_CHOICES_FIELD)),
  punchReasons: parsePunchReasons(formData.get(PUNCH_REASONS_FIELD)),
  leftOut: parseLeftOut(formData.get(LEFT_OUT_FIELD))
})

export const reviewFile = async (
  formData: FormData
): Promise<TReviewFileState> => {
  const { company } = await requireEditor()
  try {
    const data = await synchronizationModel.reviewFile(
      toParams(formData, company)
    )
    return { data, success: true }
  } catch (error) {
    const errors =
      error instanceof z.ZodError ? parseImportResolutionErrors(error) : null
    if (errors) {
      console.error(error)
      return { errors, success: false }
    }
    return toActionError(error)
  }
}

export const importFile = async (
  formData: FormData
): Promise<TImportFileState> => {
  const { company, user } = await requireEditor()
  try {
    await synchronizationModel.importFile({
      ...toParams(formData, company),
      actor: { id: user.id, name: user.name },
      reviewToken: String(formData.get(REVIEW_TOKEN_FIELD))
    })
  } catch (error) {
    return {
      ...toActionError(error),
      // A choice that was valid in the review and isn't anymore, such as a removed pattern, is a change too
      isOutdated:
        error instanceof ImportReviewOutdatedError ||
        (error instanceof z.ZodError &&
          parseImportResolutionErrors(error) !== null)
    }
  }
  refresh()
  return { success: true }
}
