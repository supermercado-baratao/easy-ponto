import { wallClockNow } from '@/infra/dayjs'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import {
  getPastCalculatedDays,
  resolvePeriod
} from '@/models/period-totals/utils'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  isUntracked,
  resolveOrganizationFilters
} from '@/models/user/utils'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'

import { generateSchema } from './schema'
import type { TAbsenteeism, TAbsenteeismParams } from './types'
import {
  findHolidayWork,
  getLastTwelveMonths,
  sumAbsenteeism,
  sumByGroup,
  sumByMonth,
  sumJustificationTypes,
  sumUserDays
} from './utils'

const generate = async (params: TAbsenteeismParams): Promise<TAbsenteeism> => {
  const { companyId, filters, ...period } = generateSchema.parse({
    ...params,
    ...resolvePeriod(params, wallClockNow(), getLastTwelveMonths)
  })
  const today = wallClockNow().format('YYYY-MM-DD')
  const [organization, rules, regimeVersions, justificationTypes] =
    await Promise.all([
      userModel.findManyWithOrganization(companyId),
      journeyRulesModel.findByCompanyId(companyId),
      journeyRegimeModel.findManyByCompanyId(companyId),
      justificationTypeRepository.findManyByCompanyId(companyId)
    ])
  const users = filterUsersByOrganization(
    filterUsers(organization.users, filters),
    resolveOrganizationFilters(organization, filters),
    organization
  ).filter((user) => !isUntracked(user))
  const companyDays = await journeyModel.findCompanyDays({
    companyId,
    users,
    period,
    rules,
    regimeVersions
  })
  const absenceTypeIds = new Set(
    justificationTypes
      .filter(({ countsAsAbsence }) => countsAsAbsence)
      .map(({ id }) => id)
  )
  const userDays = users
    .map((user) => ({
      user,
      days: getPastCalculatedDays(
        companyDays.find(({ userId }) => userId === user.id)?.days ?? [],
        today
      )
    }))
    .filter(({ days }) => days.length > 0)
    .toSorted((a, b) => a.user.name.localeCompare(b.user.name, 'pt-BR'))
  const rows = userDays.map(({ user, days }) => ({
    userId: user.id,
    name: user.name,
    pis: user.pis,
    ...sumUserDays(days, absenceTypeIds)
  }))
  const justificationRows = userDays
    .map(({ user, days }) => ({
      userId: user.id,
      name: user.name,
      pis: user.pis,
      types: sumJustificationTypes(days)
    }))
    .filter(({ types }) => types.length > 0)
  const usedTypeIds = new Set(
    justificationRows.flatMap(({ types }) => types.map(({ typeId }) => typeId))
  )
  return {
    period,
    months: sumByMonth(
      period,
      userDays.flatMap(({ days }) => days),
      absenceTypeIds
    ),
    rows,
    groups: sumByGroup(
      organization.groups,
      rows.map((row, index) => ({
        ...row,
        groupIds: userDays[index].user.groupIds
      }))
    ),
    total: sumAbsenteeism(rows),
    justificationTypes: justificationTypes
      .filter(({ id }) => usedTypeIds.has(id))
      .map(({ id, name, countsAsAbsence }) => ({ id, name, countsAsAbsence }))
      .toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    justificationRows,
    holidays: findHolidayWork(
      userDays.map(({ user, days }) => ({
        userId: user.id,
        name: user.name,
        pis: user.pis,
        days
      }))
    )
  }
}

export const absenteeismModel = { generate }
