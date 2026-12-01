import type { Company } from '@/infra/database/types'

import type { TReportImportState } from './report-import-form'

export type TImportFileState = TReportImportState & {
  data?: Company
  skippedJustifications?: number
  skippedDisregards?: number
}
