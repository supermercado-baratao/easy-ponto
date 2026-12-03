import { requireCompany } from '@/entry/session'
import { standbyPeriodModel } from '@/models/standby-period/model'
import type { TStandbyPeriodRow } from '@/models/standby-period/types'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

import type { TUserOption } from './_components/types'

type TStandbyPageData = {
  month: string
  rows: TStandbyPeriodRow[]
  users: TUserOption[]
  canEdit: boolean
}

export const getStandbyPageData = async (searchParameters: {
  month?: string
}): Promise<TStandbyPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const month = workloadCalendarModel.resolveMonth(searchParameters.month)
  const { rows, users } = await standbyPeriodModel.findMonth({
    companyId,
    month
  })
  return {
    month,
    rows,
    users: users
      .map(({ id, name }) => ({ value: id, label: name }))
      .toSorted((a, b) => a.label.localeCompare(b.label)),
    canEdit
  }
}
