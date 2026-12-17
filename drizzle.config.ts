import { defineConfig } from 'drizzle-kit'

import { isLocalDatabase } from './src/infra/database/guards'

// Hosted environments inject DATABASE_URL; only local runs read the committed file
if (!process.env.DATABASE_URL) process.loadEnvFile('.env.development')

// Neon's pooled connection runs in transaction mode, which a migration shouldn't go through
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!

// Only the Vercel build migrates a hosted database: a local run would apply the migrations of an
// unpublished branch to production (#291)
if (!process.env.VERCEL && !isLocalDatabase(url)) {
  throw new Error(
    'Refusing to migrate a database that is not local outside the Vercel build'
  )
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infra/database/schema.ts',
  out: './src/infra/database/migrations',
  dbCredentials: { url }
})
