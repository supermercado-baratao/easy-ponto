import { sql } from 'drizzle-orm'

import { database } from '@/infra/database/client'

// `/funcionarios` reads the job functions and the removals of its panels don't, so the lock holds only the
// refresh of the page and shows what the panel does before it (#323)
export const whileEmployeesRefreshIsHeld = async (
  callback: () => Promise<void>
): Promise<void> => {
  await database.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE job_functions IN ACCESS EXCLUSIVE MODE`)
    await callback()
  })
}
