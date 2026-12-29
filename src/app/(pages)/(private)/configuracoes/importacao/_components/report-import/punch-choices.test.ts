import { describe, expect, test } from 'vitest'

import type { TPunchCheck } from '@/models/synchronization/types'

import { EMPTY_PICKS, toPunchChoices } from './punch-choices'

const EMPTY_CHECK: TPunchCheck = {
  gaps: [],
  nearby: [],
  oddDays: [],
  justifiedDays: [],
  corrections: [],
  missing: []
}

const punch = (
  id: string,
  canChange = true
): TPunchCheck['gaps'][number]['punches'][number] => ({
  id,
  userId: id,
  name: id,
  datetime: new Date('2026-03-02T13:00:00Z'),
  reason: 'Esquecimento',
  isSaved: false,
  canChange
})

const check: TPunchCheck = {
  ...EMPTY_CHECK,
  gaps: [
    {
      id: 'gap',
      date: '2026-03-02',
      start: new Date('2026-03-02T12:00:00Z'),
      end: new Date('2026-03-02T17:00:00Z'),
      punches: [punch('a'), punch('b'), punch('by-hand', false)]
    }
  ],
  oddDays: [
    {
      userId: '1',
      name: 'Maria Teste',
      pis: '1',
      date: '2026-03-02',
      punches: [
        { id: 'odd', datetime: new Date('2026-03-02T13:00:00Z') },
        { id: null, datetime: new Date('2026-03-02T17:00:00Z') }
      ]
    }
  ]
}

describe('toPunchChoices', () => {
  test('Gives the reason of the gap to its punches, except the ones kept or treated by hand', () => {
    expect(
      toPunchChoices(check, {
        ...EMPTY_PICKS,
        gapReasons: { gap: 'reason' },
        keptPunches: ['b']
      }).punchReasons
    ).toEqual({ a: 'reason' })
  })

  test('Drops the choices of what the check no longer lists', () => {
    const picks = {
      gapReasons: { gap: 'reason', solved: 'reason' },
      keptPunches: [],
      leftOut: ['odd', 'solved']
    }

    expect(toPunchChoices(check, picks)).toEqual({
      punchReasons: { a: 'reason', b: 'reason' },
      leftOut: ['odd']
    })
    expect(toPunchChoices(null, picks)).toEqual({
      punchReasons: {},
      leftOut: []
    })
  })
})
