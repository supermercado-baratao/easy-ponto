import * as xlsx from 'xlsx'

import { toSpreadsheetRows } from '@/app/utils/accounting-report'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { accountingReportModel } from '@/models/accounting-report/model'

import { getPeriod } from '../utils'

export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const report = await accountingReportModel.generate({
        companyId: company.id,
        ...getPeriod(formData)
      })
      const workbook = xlsx.utils.book_new()
      xlsx.utils.book_append_sheet(
        workbook,
        xlsx.utils.aoa_to_sheet(toSpreadsheetRows(report)),
        'Contabilidade'
      )
      const content: Buffer = xlsx.write(workbook, {
        type: 'buffer',
        bookType: 'xlsx'
      })
      return {
        fileName: `relatorio-da-contabilidade_${report.period.initialDate}_${report.period.finalDate}.xlsx`,
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: new Uint8Array(content)
      }
    }
  )
}
