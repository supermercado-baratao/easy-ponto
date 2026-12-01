import { requireCompany } from '@/entry/session'
import { accountingReportModel } from '@/models/accounting-report/model'
import type { TAccountingReport } from '@/models/accounting-report/types'

export const getAccountingReportPageData = async ({
  initialDate,
  finalDate
}: {
  initialDate?: string
  finalDate?: string
}): Promise<{ report: TAccountingReport }> => {
  const { company } = await requireCompany()
  return {
    report: await accountingReportModel.generate({
      companyId: company.id,
      initialDate,
      finalDate
    })
  }
}
