import { wallClockNow } from '@/infra/dayjs'
import { journeyModel } from '@/models/journey/model'
import { getOvertimePercentages } from '@/models/journey/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  isUntracked,
  resolveOrganizationFilters
} from '@/models/user/utils'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'

import { generateSchema } from './schema'
import type { TPeriodTotals, TPeriodTotalsParams } from './types'
import {
  getPastCalculatedDays,
  resolvePeriod,
  sumPeriodDays,
  sumPeriodRows
} from './utils'

// The values are calculated, never the ones saved by a closing, so any period may be checked (#217)
const generate = async (
  params: TPeriodTotalsParams
): Promise<TPeriodTotals> => {
  const { companyId, filters, ...period } = generateSchema.parse({
    ...params,
    ...resolvePeriod(params)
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
  const [companyDays, crossesClosing] = await Promise.all([
    journeyModel.findCompanyDays({
      companyId,
      users,
      period,
      rules,
      regimeVersions
    }),
    hoursBankClosingRepository.existsInPeriod({
      companyId,
      startDate: period.initialDate,
      endDate: period.finalDate
    })
  ])
  const rows = users
    .map((user) => ({
      user,
      days: getPastCalculatedDays(
        companyDays.find(({ userId }) => userId === user.id)?.days ?? [],
        today
      )
    }))
    .filter(({ days }) => days.length > 0)
    .map(({ user, days }) => ({
      userId: user.id,
      name: user.name,
      pis: user.pis,
      ...sumPeriodDays(days)
    }))
  const totals = sumPeriodRows(rows)
  const excusedTypeIds = new Set(totals.excused.map(({ typeId }) => typeId))
  const salaryJustifiedTypeIds = new Set(
    totals.salaryJustified.map(({ typeId }) => typeId)
  )
  return {
    period,
    rows: rows.toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    totals,
    overtimePercentages: getOvertimePercentages({
      overtimeBands: rules.overtimeBands,
      overtimes: rows.map(({ overtime }) => overtime)
    }),
    nightPercentages: getOvertimePercentages({
      overtimeBands: [],
      overtimes: rows.map(({ night }) => night)
    }),
    excusedTypes: justificationTypes
      .filter(({ id }) => excusedTypeIds.has(id))
      .map(({ id, name }) => ({ id, name })),
    salaryJustifiedTypes: justificationTypes
      .filter(({ id }) => salaryJustifiedTypeIds.has(id))
      .map(({ id, name }) => ({ id, name })),
    crossesClosing
  }
}

export const periodTotalsModel = { generate }
