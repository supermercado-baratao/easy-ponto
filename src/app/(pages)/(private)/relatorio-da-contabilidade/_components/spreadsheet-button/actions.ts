'use server'

import * as xlsx from 'xlsx'

import type { TDownload } from '@/app/utils/download'
import { handleAction, type TActionState } from '@/entry/action'
import { requireCompany } from '@/entry/session'
import { accountingReportModel } from '@/models/accounting-report/model'

import { toSpreadsheetRows } from '../utils'

export const downloadSpreadsheet = async (
  _state: TActionState<TDownload>,
  formData: FormData
): Promise<TActionState<TDownload>> => {
  const { company } = await requireCompany()
  return await handleAction(async () => {
    const report = await accountingReportModel.generate({
      companyId: company.id,
      initialDate: formData.get('inicio')?.toString(),
      finalDate: formData.get('fim')?.toString()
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
  })
}
