import type {
  JobFunction,
  ShiftAssignment,
  ShiftPattern,
  UserGroup
} from '@/infra/database/types'
import { getUserFunctions } from '@/models/job-function/utils'
import { isInEffect } from '@/models/shift-assignment/utils'
import type { TUserWithOrganization } from '@/models/user/types'
import { formatAdmissionDate } from '@/models/user/utils'
import { getGroupLabel } from '@/models/user-group/utils'

import type { TEmployeeListRow } from './types'

const sortNames = (names: string[]): string[] =>
  names.toSorted((a, b) => a.localeCompare(b, 'pt-BR'))

export const buildEmployeeListRows = ({
  users,
  groups,
  jobFunctions,
  shiftPatterns,
  assignments,
  today
}: {
  users: TUserWithOrganization[]
  groups: Pick<UserGroup, 'id' | 'name' | 'parentId'>[]
  jobFunctions: Pick<JobFunction, 'id' | 'name' | 'level'>[]
  shiftPatterns: Pick<ShiftPattern, 'id' | 'name'>[]
  assignments: Pick<
    ShiftAssignment,
    'userId' | 'shiftPatternId' | 'startDate' | 'endDate'
  >[]
  today: string
}): TEmployeeListRow[] => {
  const patternNames = new Map(shiftPatterns.map(({ id, name }) => [id, name]))
  return users.map((user) => ({
    id: user.id,
    payrollNumber: user.payrollNumber,
    name: user.name,
    cpf: user.cpf,
    pis: user.pis,
    position: user.position,
    department: user.department,
    status: user.status,
    contractType: user.contractType,
    untrackedReason: user.untrackedReason,
    admissionDate: formatAdmissionDate(user),
    dismissalDate: user.dismissalDate,
    dismissalReason: user.dismissalReason,
    otherFunctions: getUserFunctions(user, jobFunctions)
      .filter(({ payroll, active }) => !payroll && active)
      .map(({ name }) => name),
    groups: sortNames(
      user.groupIds.map((groupId) => getGroupLabel(groups, groupId))
    ),
    shiftPatterns: sortNames([
      ...new Set(
        assignments
          .filter(
            (assignment) =>
              assignment.userId === user.id && isInEffect(assignment, today)
          )
          .flatMap(({ shiftPatternId }) => {
            const name = patternNames.get(shiftPatternId)
            return name ? [name] : []
          })
      )
    ])
  }))
}
