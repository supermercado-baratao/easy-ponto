import type { TPendingItemDetector } from '../types'

// Approving or refusing resolves it, so it is never dismissed (#227)
export const detectEmployeeRequests: TPendingItemDetector<
  'employeeRequests'
> = ({ employeeRequests }) =>
  employeeRequests.map((request) => ({
    key: `employee-request:${request.id}`,
    type: 'employee-request',
    ...request
  }))
