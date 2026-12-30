import { readFileSync } from 'node:fs'

const data = JSON.parse(
  readFileSync(new URL('../_mocks/company-data.json', import.meta.url), 'utf8')
)

export const read = (table) =>
  data[table].rows.map((row) =>
    Object.fromEntries(
      data[table].columns.map((column, index) => [column, row[index]])
    )
  )
