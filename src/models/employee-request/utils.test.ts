import { describe, expect, test } from 'vitest'

import type { EmployeeRequest } from '@/infra/database/types'

import { findPendingDuplicate } from './utils'

type TRequest = Pick<
  EmployeeRequest,
  'type' | 'status' | 'startDate' | 'endDate' | 'time' | 'newRestDate'
>

const createRequest = (request: Partial<TRequest> = {}): TRequest => ({
  type: 'punch-inclusion',
  status: 'pending',
  startDate: '2026-11-03',
  endDate: '2026-11-03',
  time: 1020,
  newRestDate: null,
  ...request
})

const createSwap = (restDate: string, newRestDate: string): TRequest =>
  createRequest({
    type: 'rest-swap',
    startDate: restDate,
    endDate: restDate,
    time: null,
    newRestDate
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
  test('Finds a pending rest swap that shares either day', () => {
    const request = createSwap('2026-11-14', '2026-11-18')

    expect(
      findPendingDuplicate(request, [createSwap('2026-11-21', '2026-11-14')])
    ).toBeDefined()
    expect(
      findPendingDuplicate(request, [createSwap('2026-11-18', '2026-11-25')])
    ).toBeDefined()
    expect(
      findPendingDuplicate(request, [createSwap('2026-11-21', '2026-11-25')])
    ).toBeUndefined()
    expect(
      findPendingDuplicate(request, [createAbsence('2026-11-14', '2026-11-18')])
    ).toBeUndefined()
  })
})
