import { describe, expect, test } from 'vitest'

import type { EmployeeRequest } from '@/infra/database/types'

import { findPendingDuplicate } from './utils'

type TRequest = Pick<
  EmployeeRequest,
  'type' | 'status' | 'startDate' | 'endDate' | 'time'
>

const createRequest = (request: Partial<TRequest> = {}): TRequest => ({
  type: 'punch-inclusion',
  status: 'pending',
  startDate: '2026-11-03',
  endDate: '2026-11-03',
  time: 1020,
  ...request
})

const createAbsence = (startDate: string, endDate: string): TRequest =>
  createRequest({
    type: 'absence-justification',
    startDate,
    endDate,
    time: null
  })

describe('findPendingDuplicate', () => {
  test('Finds a pending request for the same punch only', () => {
    const request = createRequest()

    expect(findPendingDuplicate(request, [createRequest()])).toBeDefined()
    expect(
      findPendingDuplicate(request, [createRequest({ time: 1021 })])
    ).toBeUndefined()
    expect(
      findPendingDuplicate(request, [createRequest({ status: 'refused' })])
    ).toBeUndefined()
  })

  test('Finds a pending justification request whose period overlaps', () => {
    const request = createAbsence('2026-11-10', '2026-11-12')

    expect(
      findPendingDuplicate(request, [createAbsence('2026-11-12', '2026-11-14')])
    ).toBeDefined()
    expect(
      findPendingDuplicate(request, [createAbsence('2026-11-13', '2026-11-13')])
    ).toBeUndefined()
    expect(
      findPendingDuplicate(request, [
        createRequest({ startDate: '2026-11-11' })
      ])
    ).toBeUndefined()
  })
})
