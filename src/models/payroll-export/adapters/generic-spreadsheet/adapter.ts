import * as xlsx from 'xlsx'

import type { TPayrollEntry, TPayrollExportAdapter } from '../../types'

export const GENERIC_SPREADSHEET_HEADER = ['Matrícula', 'Código', 'Quantidade']

// The payroll number stays text, so its leading zeros reach the payroll, and the quantity a number
const toRow = ({
  payrollNumber,
  code,
  quantity
}: TPayrollEntry): (string | number)[] => [payrollNumber, code, quantity]

export const genericSpreadsheetAdapter: TPayrollExportAdapter = {
  write: (entries) => {
    const sheet = xlsx.utils.aoa_to_sheet([
      GENERIC_SPREADSHEET_HEADER,
      ...entries.map((entry) => toRow(entry))
    ])
    const workbook = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(workbook, sheet, 'Eventos')
    const content: Buffer = xlsx.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx'
    })
    return {
      extension: 'xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      content: new Uint8Array(content)
    }
  }
}
