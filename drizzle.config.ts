import { defineConfig } from 'drizzle-kit'

// Hosted environments inject DATABASE_URL; only local runs read the committed file
if (!process.env.DATABASE_URL) process.loadEnvFile('.env.development')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infra/database/schema.ts',
  out: './src/infra/database/migrations',
  dbCredentials: {
    // Neon's pooled connection runs in transaction mode, which a migration shouldn't go through
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!
  }
})
