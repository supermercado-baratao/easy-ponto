import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { sql } from 'drizzle-orm'

import { database } from '@/infra/database/client'

// The tables are in the order of their foreign keys
type TCompanyData = Record<string, { columns: string[]; rows: unknown[][] }>

const COMPANY_DATA_PATH = path.join(
  import.meta.dirname,
  '../_mocks/company-data.json'
)

const loadCompanyData = async (): Promise<{ companyId: string }> => {
  // Read instead of imported, or `tsc` would infer a type out of every row
  const data: TCompanyData = JSON.parse(
    await readFile(COMPANY_DATA_PATH, 'utf8')
  )
  const now = Date.now()

  await database.transaction(async (tx) => {
    for (const [table, { columns, rows }] of Object.entries(data)) {
      const records = rows.map((row, position) => {
        // Some lists are ordered by the creation, so each row gets a time of its own
        const createdAt = new Date(now + position).toISOString()
        return {
          ...Object.fromEntries(
            columns.map((column, index) => [column, row[index]])
          ),
          created_at: createdAt,
          updated_at: createdAt
        }
      })
      const names = sql.join(
        [...columns, 'created_at', 'updated_at'].map((column) =>
          sql.identifier(column)
        ),
        sql`, `
      )
      await tx.execute(sql`
        INSERT INTO ${sql.identifier(table)} (${names})
        SELECT ${names}
        FROM jsonb_populate_recordset(
          NULL::${sql.identifier(table)},
          ${JSON.stringify(records)}::jsonb
        )
      `)
    }
  })

  const { columns, rows } = data.companies
  return { companyId: rows[0][columns.indexOf('id')] as string }
}

export { COMPANY_DATA_PATH, loadCompanyData }
export type { TCompanyData }
