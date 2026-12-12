import {
  CONTRACT_TYPE_PARAMS,
  getContractTypeFromParameter
} from '@/app/utils/contract-type'
import { toPeriodTotalsParams } from '@/app/utils/period-totals'
import { getStatusFromParameter, STATUS_PARAMS } from '@/app/utils/user-status'
import { requireCompany } from '@/entry/session'
import { absenteeismModel } from '@/models/absenteeism/model'
import { userModel } from '@/models/user/model'
import { getPositions, resolveOrganizationFilters } from '@/models/user/utils'

import type { TAbsenteeismPageData } from './_components/types'

export const getAbsenteeismPageData = async (
  searchParameters: Record<string, string | undefined>
): Promise<TAbsenteeismPageData> => {
  const { company } = await requireCompany()
  const params = toPeriodTotalsParams((field) => searchParameters[field])
  const [report, { users, groups, jobFunctions }] = await Promise.all([
    absenteeismModel.generate({ companyId: company.id, ...params }),
    userModel.findManyWithOrganization(company.id)
  ])
  const organizationFilters = resolveOrganizationFilters(
    { groups, jobFunctions },
    params.filters ?? {}
  )
  const status = getStatusFromParameter(searchParameters.situacao)
  const contractType = getContractTypeFromParameter(searchParameters.contrato)
  return {
    report,
    positions: getPositions(users),
    groups,
    jobFunctions,
    filters: {
      name: params.filters?.name ?? '',
      position: params.filters?.position ?? null,
      status: status ? STATUS_PARAMS[status] : null,
      contractType: contractType ? CONTRACT_TYPE_PARAMS[contractType] : null,
      group: organizationFilters.group,
      jobFunction: organizationFilters.jobFunction
    }
  }
}
