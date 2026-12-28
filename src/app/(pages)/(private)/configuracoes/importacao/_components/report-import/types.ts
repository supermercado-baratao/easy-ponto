import type { TActionError } from '@/entry/action'
import type {
  TCodeResolutions,
  TFileReview,
  TMotiveResolutions,
  TScheduleChoice
} from '@/models/synchronization/types'

export type TImportResolutions = {
  resolutions: TCodeResolutions
  motiveResolutions: TMotiveResolutions
}

export type TScheduleChoices = Record<string, TScheduleChoice>

export type TPunchChoices = {
  punchReasons: Record<string, string>
  leftOut: string[]
}

export type TImportErrors = Record<string, string>

export type TReviewFileState = TActionError & {
  success: boolean
  data?: TFileReview
  errors?: TImportErrors
}

export type TImportFileState = TActionError & {
  success: boolean
  // The data changed since the review, so the page offers a new one
  isOutdated?: boolean
}
