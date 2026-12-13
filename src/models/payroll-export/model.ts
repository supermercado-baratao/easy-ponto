import type { PayrollEventCode } from '@/infra/database/types'
import { accountingReportModel } from '@/models/accounting-report/model'
import type { TAccountingReport } from '@/models/accounting-report/types'
import {
  buildAuditEvent,
  type TAuditActor,
  type TAuditSnapshot
} from '@/models/audit-event/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { getNightWork } from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { payrollEventCodeRepository } from '@/repositories/payroll-event-code-repository'

import { genericSpreadsheetAdapter } from './adapters/generic-spreadsheet/adapter'
import { PayrollExportIncompleteError } from './errors'
import { companyIdSchema, exportSchema, saveCodesSchema } from './schema'
import type {
  TPayrollCodesFormData,
  TPayrollEvent,
  TPayrollEventCode,
  TPayrollExport,
  TPayrollExportAdapter,
  TPayrollExportFormat,
  TPayrollExportParams
} from './types'
import {
  buildEntries,
  findCode,
  findExportIssues,
  getPayrollCodeFieldName,
  hasExportIssues,
  listPayrollEvents
} from './utils'

const ADAPTERS: Record<TPayrollExportFormat, TPayrollExportAdapter> = {
  'generic-spreadsheet': genericSpreadsheetAdapter
}

// The percentages of the company's bands and night work, besides the report's, so a code is set before the
// percentage first shows in a period
const findCodes = async (
  companyId: string,
  report: Pick<TAccountingReport, 'payablePercentages' | 'nightPercentages'>
): Promise<TPayrollEventCode[]> => {
  const id = companyIdSchema.parse(companyId)
  const [codes, bands, versions] = await Promise.all([
    payrollEventCodeRepository.findManyByCompanyId(id),
    journeyRulesModel.findOvertimeBands(id),
    journeyRegimeModel.findManyByCompanyId(id)
  ])
  const events = listPayrollEvents({
    payablePercentages: [
      ...bands.map(({ percentage }) => percentage),
      ...report.payablePercentages
    ],
    nightPercentages: [
      ...versions.flatMap((version) => {
        const nightWork = getNightWork(version)
        return nightWork ? [nightWork.percentage] : []
      }),
      ...report.nightPercentages
    ],
    codes
  })
  return events.map((reference) => ({
    ...reference,
    code: findCode(codes, reference) ?? null
  }))
}

const toCodesSnapshot = (codes: PayrollEventCode[]): TAuditSnapshot =>
  Object.fromEntries(
    codes.map(({ event, percentage, code }) => [
      getPayrollCodeFieldName({
        event: event as TPayrollEvent,
        percentage
      }),
      code
    ])
  )

const saveCodes = async (
  data: TPayrollCodesFormData,
  actor: TAuditActor
): Promise<PayrollEventCode[]> => {
  const validData = saveCodesSchema.parse(data)
  const before = await payrollEventCodeRepository.findManyByCompanyId(
    validData.companyId
  )
  return await payrollEventCodeRepository.replace(validData, (after) =>
    buildAuditEvent({
      actor,
      companyId: validData.companyId,
      entityType: 'payroll-event-codes',
      entityId: validData.companyId,
      action: before.length === 0 ? 'create' : 'update',
      summary: 'Códigos da folha',
      before: before.length === 0 ? null : toCodesSnapshot(before),
      after: toCodesSnapshot(after)
    })
  )
}

const generate = async (
  params: TPayrollExportParams
): Promise<TPayrollExport> => {
  const { companyId, format, ...dates } = exportSchema.parse(params)
  const [report, codes] = await Promise.all([
    accountingReportModel.generate({ companyId, ...dates }),
    payrollEventCodeRepository.findManyByCompanyId(companyId)
  ])
  const issues = findExportIssues(report.rows, codes)
  if (hasExportIssues(issues)) throw new PayrollExportIncompleteError(issues)
  return {
    period: report.period,
    ...ADAPTERS[format].write(buildEntries(report.rows, codes))
  }
}

export const payrollExportModel = { findCodes, saveCodes, generate }
