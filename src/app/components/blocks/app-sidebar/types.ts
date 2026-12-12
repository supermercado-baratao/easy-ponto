export type TSidebarCompany = {
  id: string
  name: string
}

// Each count is read without blocking the page, and a failure gives null, which hides it
export type TSidebarCounts = {
  pendingItems: Promise<number | null>
  employeeRequests: Promise<number | null>
}
