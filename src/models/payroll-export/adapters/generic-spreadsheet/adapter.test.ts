// @vitest-environment node
import { describe, expect, test } from 'vitest'
import * as xlsx from 'xlsx'

import { genericSpreadsheetAdapter } from './adapter'

describe('genericSpreadsheetAdapter', () => {
  test('Writes the payroll number as text and the quantity as a number', () => {
    const { extension, content } = genericSpreadsheetAdapter.write([
      {
        payrollNumber: '0012',
        name: 'Funcionário',
        event: 'payable',
        percentage: 50,
        code: '101',
        unit: 'hours',
        quantity: 1.5
      }
    ])
    const workbook = xlsx.read(content, { type: 'array' })
    const rows = xlsx.utils.sheet_to_json<unknown[]>(
      workbook.Sheets[workbook.SheetNames[0]],
      { header: 1 }
    )
    expect(extension).toBe('xlsx')
    expect(rows).toEqual([
      ['Matrícula', 'Código', 'Quantidade'],
      ['0012', '101', 1.5]
    ])
  })
})
