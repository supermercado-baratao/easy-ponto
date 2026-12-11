import { describe, expect, test } from 'vitest'

import type { Justification } from '@/infra/database/types'

import { findOverlappingJustification, planBulkJustification } from './utils'

type TPeriod = Pick<
  Justification,
  'startDate' | 'endDate' | 'startTime' | 'endTime'
>

const DATE = '2026-11-10'

const wholeDays = (startDate: string, endDate: string): TPeriod => ({
  startDate,
  endDate,
  startTime: null,
  endTime: null
})

const timed = (startTime: number, endTime: number): TPeriod => ({
  startDate: DATE,
  endDate: DATE,
  startTime,
  endTime
})

describe('findOverlappingJustification', () => {
  test('Finds a justification that shares a day', () => {
    const vacation = wholeDays('2026-11-10', '2026-11-20')
    expect(
      findOverlappingJustification(wholeDays('2026-11-20', '2026-11-21'), [
        vacation
      ])
    ).toBe(vacation)
    expect(
      findOverlappingJustification(wholeDays('2026-11-21', '2026-11-22'), [
        vacation
      ])
    ).toBeUndefined()
  })

  test('Treats a whole-day justification as overlapping any time of the day', () => {
    const shift = timed(840, 940)
    expect(
      findOverlappingJustification(wholeDays('2026-11-10', '2026-11-10'), [
        shift
      ])
    ).toBe(shift)
    expect(
      findOverlappingJustification(shift, [
        wholeDays('2026-11-09', '2026-11-11')
      ])
    ).toBeDefined()
  })

  test('Allows two times of the same day that do not cross', () => {
    const morning = timed(420, 660)
    expect(
      findOverlappingJustification(timed(660, 980), [morning])
    ).toBeUndefined()
    expect(findOverlappingJustification(timed(600, 980), [morning])).toBe(
      morning
    )
  })
})

describe('planBulkJustification', () => {
  const ana = { id: 'ana', name: 'Ana' }
  const bruno = { id: 'bruno', name: 'Bruno' }
  const carla = { id: 'carla', name: 'Carla' }

  test('Leaves out whoever has a justification that overlaps the new one', () => {
    const morning = { ...timed(420, 660), userId: 'ana' }
    const afternoon = { ...timed(780, 1000), userId: 'bruno' }

    const plan = planBulkJustification({
      justification: timed(480, 600),
      users: [ana, bruno],
      justifications: [morning, afternoon],
      terminations: []
    })

    expect(plan).toEqual({
      users: [bruno],
      excluded: [{ user: ana, reason: 'overlap', justification: morning }]
    })
  })

  test('Leaves out whoever has a shift justification on a day the new one covers whole', () => {
    const shift = { ...timed(780, 1000), userId: 'ana' }

    const plan = planBulkJustification({
      justification: wholeDays('2026-11-09', '2026-11-11'),
      users: [ana],
      justifications: [shift],
      terminations: []
    })

    expect(plan.excluded).toEqual([
      { user: ana, reason: 'overlap', justification: shift }
    ])
  })

  test('Leaves out whoever had the hours bank closed by a termination on one of the days', () => {
    const plan = planBulkJustification({
      justification: wholeDays('2026-11-09', '2026-11-11'),
      users: [ana, bruno, carla],
      justifications: [],
      terminations: [
        { userId: 'ana', startDate: '2026-10-01', endDate: '2026-11-09' },
        { userId: 'bruno', startDate: '2026-10-01', endDate: '2026-11-08' }
      ]
    })

    expect(plan).toEqual({
      users: [bruno, carla],
      excluded: [{ user: ana, reason: 'closed', endDate: '2026-11-09' }]
    })
  })
})
