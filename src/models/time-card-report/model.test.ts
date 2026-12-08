import { describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import { ReportFileTooLargeError } from './errors'
import { timeCardReportModel } from './model'
import type { TTimeCardReportFormat } from './types'
import { MAX_REPORT_FILE_MEGABYTES } from './utils'

describe('Time Card Report Model', () => {
  describe('read', () => {
    test('Refuses a format without an adapter', async () => {
      await expect(
        timeCardReportModel.read(
          'unknown' as TTimeCardReportFormat,
          new File([], 'report.xls')
        )
      ).rejects.toBeInstanceOf(ZodError)
    })

    test('Refuses a file over the size limit', async () => {
      const content = new Uint8Array(
        MAX_REPORT_FILE_MEGABYTES * 1024 * 1024 + 1
      )
      await expect(
        timeCardReportModel.read('secullum', new File([content], 'report.xls'))
      ).rejects.toBeInstanceOf(ReportFileTooLargeError)
    })
  })
})
