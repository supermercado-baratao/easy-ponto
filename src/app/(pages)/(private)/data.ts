import { cache } from 'react'

import { employeeRequestModel } from '@/models/employee-request/model'
import { pendingItemModel } from '@/models/pending-item/model'
import type { TPendingItems } from '@/models/pending-item/types'

// The layout's count and the page calculate the same list, so they share it within a request. The
// parameters are apart because `cache` compares an object by reference (#335)
export const getPendingItems = cache(
  async (companyId: string, canEdit: boolean): Promise<TPendingItems> =>
    await pendingItemModel.findManyByCompanyId({ companyId, canEdit })
)

// A failure only hides the count of the sidebar, never the page
export const countPendingItems = async ({
  companyId,
  canEdit
}: {
  companyId: string
  canEdit: boolean
}): Promise<number | null> => {
  try {
    const { open } = await getPendingItems(companyId, canEdit)
    return open.length
  } catch (error) {
    console.error(error)
    return null
  }
}

// Only an editor approves or refuses, so the viewer gets no count
export const countEmployeeRequests = async ({
  companyId,
  canEdit
}: {
  companyId: string
  canEdit: boolean
}): Promise<number | null> => {
  if (!canEdit) return null
  try {
    return await employeeRequestModel.countPending(companyId)
  } catch (error) {
    console.error(error)
    return null
  }
}
