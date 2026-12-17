import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

import { assertTestDatabase } from './src/infra/database/guards'

// An exported variable wins over every env file, so a production URL in the shell would reach the
// tests, which clear and populate their database (#291). Every project checks it, lint-staged's too
assertTestDatabase(process.env)

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: [...configDefaults.exclude, 'src/tests/**'],
          setupFiles: ['vitest.setup.ts']
        }
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['src/tests/integration/**/*.test.ts'],
          setupFiles: ['src/tests/setup.ts'],
          // The files share one database
          fileParallelism: false,
          testTimeout: 15_000
        }
      },
      {
        extends: true,
        test: {
          name: 'external',
          environment: 'node',
          include: ['src/tests/external/**/*.test.ts'],
          setupFiles: ['src/tests/setup.ts'],
          // The files share one database and one physical device
          fileParallelism: false,
          testTimeout: 60_000
        }
      }
    ]
  }
})
