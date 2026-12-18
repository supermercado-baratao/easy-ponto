import { requireCompany } from '@/entry/session'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'

export const getShiftPatternsPageData = async (): Promise<{
  shiftPatterns: TShiftPatternWithVersions[]
  userCounts: Record<string, number>
  today: string
  canEdit: boolean
}> => {
  const { company, canEdit } = await requireCompany()
  const today = wallClockNow().format('YYYY-MM-DD')
  const [shiftPatterns, userCounts] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    shiftAssignmentModel.countUsersInEffectByShiftPattern(company.id, today)
  ])
  return { shiftPatterns, userCounts, today, canEdit }
}
