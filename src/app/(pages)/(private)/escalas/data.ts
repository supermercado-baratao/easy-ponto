import { toSheetUsers } from '@/app/utils/sheet-users'
import { requireCompany } from '@/entry/session'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import type { TRotationMonth } from '@/models/shift-assignment/types'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { userModel } from '@/models/user/model'
import { getPositions, isInactiveUser } from '@/models/user/utils'

import type { TLinkableEmployees } from './_components/link-employees-sheet/types'

const NO_EMPLOYEES: TLinkableEmployees = {
  users: [],
  positions: [],
  groups: [],
  jobFunctions: []
}

// Only an editor links employees, and only the active ones join a pattern (#294)
const findLinkableEmployees = async (
  companyId: string
): Promise<TLinkableEmployees> => {
  const { users, groups, jobFunctions } =
    await userModel.findManyWithOrganization(companyId)
  const active = users.filter((user) => !isInactiveUser(user))
  return {
    users: toSheetUsers(active),
    positions: getPositions(active),
    groups,
    jobFunctions
  }
}

export const getShiftPatternsPageData = async (): Promise<{
  shiftPatterns: TShiftPatternWithVersions[]
  userCounts: Record<string, number>
  rotations: Record<string, TRotationMonth[]>
  employees: TLinkableEmployees
  today: string
  canEdit: boolean
}> => {
  const { company, canEdit } = await requireCompany()
  const today = wallClockNow().format('YYYY-MM-DD')
  const [shiftPatterns, userCounts, rotations, employees] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    shiftAssignmentModel.countUsersInEffectByShiftPattern(company.id, today),
    shiftAssignmentModel.findRotations(company.id, today),
    canEdit ? findLinkableEmployees(company.id) : NO_EMPLOYEES
  ])
  return { shiftPatterns, userCounts, rotations, employees, today, canEdit }
}
