import { requireCompany } from '@/entry/session'
import type { PunchReason } from '@/infra/database/types'
import { punchReasonModel } from '@/models/punch-reason/model'

export const getPunchReasonsPageData = async (): Promise<{
  reasons: PunchReason[]
  canEdit: boolean
}> => {
  const { company, canEdit } = await requireCompany()
  return {
    reasons: await punchReasonModel.findManyByCompanyId(company.id),
    canEdit
  }
}
