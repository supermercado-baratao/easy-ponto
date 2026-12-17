import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

import { assertTestDatabase } from '@/infra/database/guards'

// Loaded first because a loaded variable is never overwritten: tests must not touch the development database
process.loadEnvFile('.env.test')

// The git-ignored .env.local holds the credentials of the real device for the external tests. Only
// those are taken, so no database variable of that file reaches the tests (#291)
if (existsSync('.env.local')) {
  const local = parseEnv(readFileSync('.env.local', 'utf8'))
  for (const [key, value] of Object.entries(local)) {
    if (value !== undefined && key.startsWith('DEVICE_'))
      process.env[key] ??= value
  }
}

assertTestDatabase(process.env)
