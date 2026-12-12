import * as xlsx from 'xlsx'

import { toSpreadsheetSheets } from '@/app/utils/absenteeism'
import { toPeriodTotalsParams } from '@/app/utils/period-totals'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { absenteeismModel } from '@/models/absenteeism/model'

export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const report = await absenteeismModel.generate({
        companyId: company.id,
        ...toPeriodTotalsParams(
          (field) => formData.get(field)?.toString() || undefined
        )
      })
      const workbook = xlsx.utils.book_new()
      for (const { name, rows } of toSpreadsheetSheets(report)) {
        xlsx.utils.book_append_sheet(
          workbook,
          xlsx.utils.aoa_to_sheet(rows),
          name
        )
      }
      const content: Buffer = xlsx.write(workbook, {
        type: 'buffer',
        bookType: 'xlsx'
      })
      return {
        fileName: `absenteismo_${report.period.initialDate}_${report.period.finalDate}.xlsx`,
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: new Uint8Array(content)
      }
    }
  )
}
