import { employeeRequestModel } from '@/models/employee-request/model'
import { pendingItemModel } from '@/models/pending-item/model'

// A failure only hides the count of the sidebar, never the page
export const countPendingItems = async (params: {
  companyId: string
  canEdit: boolean
}): Promise<number | null> => {
  try {
    return await pendingItemModel.countOpen(params)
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
