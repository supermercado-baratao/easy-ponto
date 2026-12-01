import type { TTimeCardReportAdapter } from '@/models/time-card-report/types'

import { extractReport, readRows } from './file'

export const secullumAdapter: TTimeCardReportAdapter = {
  read: async (file) => extractReport(await readRows(file))
}
