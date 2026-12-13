import { requireCompany } from '@/entry/session'
import { accountingReportModel } from '@/models/accounting-report/model'
import type { TAccountingReport } from '@/models/accounting-report/types'
import { payrollExportModel } from '@/models/payroll-export/model'
import type {
  TPayrollEventCode,
  TPayrollExportIssues
} from '@/models/payroll-export/types'
import { findExportIssues } from '@/models/payroll-export/utils'

export const getAccountingReportPageData = async ({
  initialDate,
  finalDate
}: {
  initialDate?: string
  finalDate?: string
}): Promise<{
  report: TAccountingReport
  codes: TPayrollEventCode[]
  issues: TPayrollExportIssues
  canEdit: boolean
}> => {
  const { company, canEdit } = await requireCompany()
  const report = await accountingReportModel.generate({
    companyId: company.id,
    initialDate,
    finalDate
  })
  const codes = await payrollExportModel.findCodes(company.id, report)
  return {
    report,
    codes,
    issues: findExportIssues(report.rows, codes),
    canEdit
  }
}
