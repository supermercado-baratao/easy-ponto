import * as xlsx from 'xlsx'

import {
  toPeriodTotalsParams,
  toSpreadsheetRows
} from '@/app/utils/period-totals'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { periodTotalsModel } from '@/models/period-totals/model'

export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const report = await periodTotalsModel.generate({
        companyId: company.id,
        ...toPeriodTotalsParams(
          (field) => formData.get(field)?.toString() || undefined
        )
      })
      const workbook = xlsx.utils.book_new()
      xlsx.utils.book_append_sheet(
        workbook,
        xlsx.utils.aoa_to_sheet(toSpreadsheetRows(report)),
        'Totais'
      )
      const content: Buffer = xlsx.write(workbook, {
        type: 'buffer',
        bookType: 'xlsx'
      })
      return {
        fileName: `totais_${report.period.initialDate}_${report.period.finalDate}.xlsx`,
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: new Uint8Array(content)
      }
    }
  )
}
