import { requireCompany } from '@/entry/session'
import type {
  JustificationType,
  TCollectiveVacationWithRelations,
  UserGroup
} from '@/infra/database/types'
import { collectiveVacationModel } from '@/models/collective-vacation/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { userGroupModel } from '@/models/user-group/model'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import type {
  TVacationMonth,
  TVacationPlanRow
} from '@/models/vacation-plan/types'
import { groupByMonth } from '@/models/vacation-plan/utils'

type TVacationsPageData = {
  year: number
  rows: TVacationPlanRow[]
  months: TVacationMonth[]
  types: JustificationType[]
  collectiveVacations: TCollectiveVacationWithRelations[]
  groups: UserGroup[]
  canEdit: boolean
}

export const getVacationsPageData = async (searchParameters: {
  year?: string
}): Promise<TVacationsPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const year = vacationPlanModel.resolveYear(searchParameters.year)
  const [rows, types, collectiveVacations, groups] = await Promise.all([
    vacationPlanModel.findManyByYear({ companyId, year }),
    justificationTypeModel.findManyByCompanyId(companyId),
    collectiveVacationModel.findManyByYear({ companyId, year }),
    userGroupModel.findManyByCompanyId(companyId)
  ])
  return {
    year,
    rows,
    months: groupByMonth(
      year,
      rows.flatMap(({ user, acquisitions, unmatchedVacations }) =>
        [
          ...(acquisitions ?? []).flatMap(({ vacations }) => vacations),
          ...unmatchedVacations
        ].map((vacation) => ({ user, vacation }))
      )
    ),
    types,
    collectiveVacations,
    groups,
    canEdit
  }
}
