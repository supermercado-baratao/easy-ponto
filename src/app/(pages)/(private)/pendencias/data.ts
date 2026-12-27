import { requireCompany } from '@/entry/session'

import { getPendingItems } from '../data'
import type { TPendingItemsPageData } from './_components/types'
import {
  getTabFromParameter,
  getTypeFromParameter,
  paginateGroups
} from './_components/utils'

export const getPendingItemsPageData = async (
  searchParameters: Record<string, string | undefined>
): Promise<TPendingItemsPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const { open, dismissed, limits } = await getPendingItems(companyId, canEdit)
  const tab = getTabFromParameter(searchParameters.aba)
  return {
    tab,
    groups: paginateGroups(tab === 'open' ? open : dismissed, {
      type: getTypeFromParameter(searchParameters.grupo),
      page: Number(searchParameters.pagina)
    }),
    totals: { open: open.length, dismissed: dismissed.length },
    limits,
    canEdit
  }
}
