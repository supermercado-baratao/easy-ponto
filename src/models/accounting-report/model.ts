import { hoursBankModel } from '@/models/hours-bank/model'
import { userRepository } from '@/repositories/user-repository'

import { generateSchema } from './schema'
import type { TAccountingReport, TAccountingReportParams } from './types'
import {
  getPercentagesWithMinutes,
  sumAccountingRows,
  toAccountingRow
} from './utils'

// The hours report already holds what the payroll uses: the accountant gets it per employee, by percentage
const generate = async (
  params: TAccountingReportParams
): Promise<TAccountingReport> => {
  const { companyId, ...dates } = generateSchema.parse(params)
  const [report, users] = await Promise.all([
    hoursBankModel.generate({ companyId, ...dates, order: 'name' }),
    userRepository.findManyByCompanyId(companyId)
  ])
  const rows = report.rows.map((row) =>
    toAccountingRow(
      row,
      users.find(({ id }) => id === row.userId)
    )
  )
  return {
    period: report.period,
    closed: report.closing !== null,
    payablePercentages: getPercentagesWithMinutes(
      rows.map(({ payable }) => payable)
    ),
    nightPercentages: getPercentagesWithMinutes(rows.map(({ night }) => night)),
    rows,
    totals: sumAccountingRows(rows)
  }
}

export const accountingReportModel = { generate }
