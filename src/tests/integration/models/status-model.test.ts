import { beforeAll, describe, expect, test } from 'vitest'

import { statusModel } from '@/models/status/model'
import { TStatusCheckData } from '@/models/status/types'
import orchestrator from '@/tests/orchestrator'

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

describe('Status Model', () => {
  describe('Anonymous user', () => {
    test('Retrieving current system status', async () => {
      const data = await statusModel.check()
      const expectedData: TStatusCheckData = {
        dependencies: {
          database: {
            version: expect.stringMatching(/^18\.\d+$/),
            maxConnections: '100',
            // The pool makes the exact count unpredictable: https://node-postgres.com/features/pooling
            openedConnections: expect.any(Number)
          }
        },
        updatedAt: expect.any(Date)
      }

      expect(data).toEqual(expectedData)
      expect(
        data.dependencies.database.openedConnections
      ).toBeGreaterThanOrEqual(1)
    })
  })
})
