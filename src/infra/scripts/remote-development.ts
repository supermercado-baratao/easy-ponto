import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

import { readMigrationFiles } from 'drizzle-orm/migrator'
import pg from 'pg'

import {
  findMigrationDifferences,
  hasMigrationDifferences,
  type TMigration
} from '@/infra/database/guards'

// Neither Next nor the tests load this file on their own, so the production credentials only reach
// the process this script starts (#291)
const REMOTE_ENVIRONMENT_FILE = '.env.remote.local'
const PORT = 3002

const readRemoteEnvironment = (): {
  DATABASE_URL: string
  BETTER_AUTH_SECRET: string
  SETUP_TOKEN?: string
  DATABASE_URL_READONLY?: string
} => {
  if (!existsSync(REMOTE_ENVIRONMENT_FILE)) {
    throw new Error(
      `${REMOTE_ENVIRONMENT_FILE} not found: see "Database & local services" in AGENTS.md`
    )
  }
  const {
    DATABASE_URL,
    BETTER_AUTH_SECRET,
    SETUP_TOKEN,
    DATABASE_URL_READONLY
  } = parseEnv(readFileSync(REMOTE_ENVIRONMENT_FILE, 'utf8'))
  if (!DATABASE_URL || !BETTER_AUTH_SECRET) {
    throw new Error(
      `${REMOTE_ENVIRONMENT_FILE} needs DATABASE_URL and BETTER_AUTH_SECRET`
    )
  }
  return {
    DATABASE_URL,
    BETTER_AUTH_SECRET,
    SETUP_TOKEN,
    DATABASE_URL_READONLY
  }
}

const readAppliedMigrations = async (url: string): Promise<TMigration[]> => {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const { rows } = await client.query<TMigration>(
      'SELECT name, hash FROM drizzle.__drizzle_migrations'
    )
    return rows
  } finally {
    await client.query('ROLLBACK')
    await client.end()
  }
}

// Only the Vercel build migrates production, so code with other migrations would read a schema it
// doesn't know
const checkMigrations = async (url: string): Promise<void> => {
  const local = readMigrationFiles({
    migrationsFolder: 'src/infra/database/migrations'
  })
  const differences = findMigrationDifferences(
    local,
    await readAppliedMigrations(url)
  )
  if (!hasMigrationDifferences(differences)) return

  const lines = [
    'Refusing to start: the local migrations differ from the ones applied to the remote database',
    ...differences.pending.map((name) => `  not applied: ${name}`),
    ...differences.unknown.map((name) => `  missing locally: ${name}`),
    ...differences.changed.map((name) => `  changed after applied: ${name}`)
  ]
  throw new Error(lines.join('\n'))
}

const remote = readRemoteEnvironment()
await checkMigrations(remote.DATABASE_URL_READONLY ?? remote.DATABASE_URL)

// Every key the app reads is set here, so none comes from the env files `next dev` loads
const appEnvironment = {
  DATABASE_URL: remote.DATABASE_URL,
  BETTER_AUTH_SECRET: remote.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: `http://localhost:${PORT}`,
  SETUP_TOKEN: remote.SETUP_TOKEN ?? '',
  // Without Ably the local app never wakes the agent of the store; a device command still waits for
  // its next run
  ABLY_API_KEY: '',
  NEXT_DIST_DIR: '.next/remote'
}

const child = spawn('pnpm', ['exec', 'next', 'dev', '--port', String(PORT)], {
  stdio: 'inherit',
  env: { ...process.env, ...appEnvironment }
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => child.kill(signal))
}
child.on('exit', (code: number | null) => {
  if (code !== null) process.exitCode = code
})
