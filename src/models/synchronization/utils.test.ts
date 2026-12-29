import { describe, expect, test } from 'vitest'

import { isSynchronizationOverdue } from './utils'

const NOW = new Date('2026-12-07T18:00:00Z')

describe('isSynchronizationOverdue', () => {
  test('Counts from the last success', () => {
    expect(
      isSynchronizationOverdue({
        lastSucceededAt: new Date('2026-12-07T11:59:00Z'),
        since: new Date('2026-12-01T00:00:00Z'),
        now: NOW
      })
    ).toBe(true)
    expect(
      isSynchronizationOverdue({
        lastSucceededAt: new Date('2026-12-07T12:01:00Z'),
        since: new Date('2026-12-01T00:00:00Z'),
        now: NOW
      })
    ).toBe(false)
  })

  test('Counts from when the device was saved for a company never synchronized', () => {
    expect(
      isSynchronizationOverdue({
        lastSucceededAt: null,
        since: new Date('2026-12-07T13:00:00Z'),
        now: NOW
      })
    ).toBe(false)
    expect(
      isSynchronizationOverdue({
        lastSucceededAt: null,
        since: new Date('2026-12-07T11:00:00Z'),
        now: NOW
      })
    ).toBe(true)
  })

  test('Counts from the reactivation of a device whose last success is older', () => {
    expect(
      isSynchronizationOverdue({
        lastSucceededAt: new Date('2026-11-01T12:00:00Z'),
        since: new Date('2026-12-07T17:00:00Z'),
        now: NOW
      })
    ).toBe(false)
  })
})
