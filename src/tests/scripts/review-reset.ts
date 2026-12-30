import { parseArgs } from 'node:util'

import pg from 'pg'

import { execAsync } from '@/tests/_utils/exec-async'
import {
  readReviewEnvironment,
  REVIEW_DATABASE
} from '@/tests/_utils/review-environment'

// Empty, the review starts from the setup of the first company
const { values } = parseArgs({
  options: { empty: { type: 'boolean', default: false } }
})

const { developmentUrl, environment } = readReviewEnvironment()

const client = new pg.Client({ connectionString: developmentUrl })
await client.connect()
try {
  const name = pg.escapeIdentifier(REVIEW_DATABASE)
  await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
  await client.query(`CREATE DATABASE ${name}`)
} finally {
  await client.end()
}

delete process.env.DATABASE_URL_UNPOOLED
Object.assign(process.env, environment)
await execAsync('pnpm migrations:up')

if (values.empty) {
  console.log(`${REVIEW_DATABASE} is empty: run pnpm review:start`)
} else {
  // Imported after the environment is set, since the client connects to the database it finds there
  const { default: orchestrator, MOCKED_ADMIN } =
    await import('@/tests/orchestrator')
  const { database } = await import('@/infra/database/client')
  await orchestrator.populateDatabaseWithCompanyData()
  await database.$client.end()
  console.log(
    `${REVIEW_DATABASE} has the company data: run pnpm review:start and sign in as ${MOCKED_ADMIN.email} (${MOCKED_ADMIN.password})`
  )
}
