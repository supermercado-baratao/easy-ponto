import * as xlsx from 'xlsx'

import {
  toEmployeeListFilters,
  toSpreadsheetRows
} from '@/app/utils/employee-list'
import { handleDownload } from '@/entry/download'
import { requireCompany } from '@/entry/session'
import { wallClockNow } from '@/infra/dayjs'
import { employeeListModel } from '@/models/employee-list/model'

export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireCompany,
    async ({ company }, formData) => {
      const rows = await employeeListModel.generate({
        companyId: company.id,
        filters: toEmployeeListFilters(
          (field) => formData.get(field)?.toString() || undefined
        )
      })
      const workbook = xlsx.utils.book_new()
      xlsx.utils.book_append_sheet(
        workbook,
        xlsx.utils.aoa_to_sheet(toSpreadsheetRows(rows)),
        'Funcionários'
      )
      const content: Buffer = xlsx.write(workbook, {
        type: 'buffer',
        bookType: 'xlsx'
      })
      return {
        fileName: `funcionarios_${wallClockNow().format('YYYY-MM-DD')}.xlsx`,
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: new Uint8Array(content)
      }
    }
  )
}
