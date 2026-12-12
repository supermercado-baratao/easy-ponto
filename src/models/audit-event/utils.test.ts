import { describe, expect, test } from 'vitest'

import {
  buildAuditEvent,
  diffSnapshots,
  formatAuditPairs,
  formatAuditPeriod,
  formatAuditTime,
  toRowSnapshot
} from './utils'

const actor = { id: 'actor-id', name: 'Ana' }

describe('diffSnapshots', () => {
  test('keeps only the fields that changed', () => {
    expect(
      diffSnapshots(
        { name: 'Natal', optional: false, groups: ['A'] },
        { name: 'Natal', optional: true, groups: ['A'] }
      )
    ).toEqual({ before: { optional: false }, after: { optional: true } })
  })

  test('marks a field only one side has as null on the other', () => {
    expect(diffSnapshots({ note: 'x' }, { endDate: '2026-01-02' })).toEqual({
      before: { note: 'x', endDate: null },
      after: { note: null, endDate: '2026-01-02' }
    })
  })

  test('compares lists by their content', () => {
    expect(
      diffSnapshots({ versions: ['a', 'b'] }, { versions: ['a', 'c'] })
    ).toEqual({
      before: { versions: ['a', 'b'] },
      after: { versions: ['a', 'c'] }
    })
  })

  test('keeps the whole snapshot of an inclusion and of a removal', () => {
    expect(diffSnapshots(null, { name: 'Natal' })).toEqual({
      before: null,
      after: { name: 'Natal' }
    })
    expect(diffSnapshots({ name: 'Natal' }, null)).toEqual({
      before: { name: 'Natal' },
      after: null
    })
  })

  test('leaves out passwords, tokens, hashes and certificates', () => {
    expect(
      diffSnapshots(null, {
        ip: '10.0.0.1',
        password: 'secret',
        sessionToken: 'token',
        tokenHash: 'hash',
        certificateFile: 'pfx'
      })
    ).toEqual({ before: null, after: { ip: '10.0.0.1' } })
  })
})

describe('buildAuditEvent', () => {
  const base = {
    actor,
    companyId: 'company-id',
    entityType: 'holiday' as const,
    entityId: 'holiday-id',
    summary: 'Natal'
  }

  test('copies the actor and defaults to a manual source', () => {
    expect(
      buildAuditEvent({ ...base, action: 'create', after: { name: 'Natal' } })
    ).toEqual({
      entityType: 'holiday',
      entityId: 'holiday-id',
      action: 'create',
      summary: 'Natal',
      before: null,
      after: { name: 'Natal' },
      userId: null,
      actorId: 'actor-id',
      actorName: 'Ana',
      companyId: 'company-id',
      source: 'manual'
    })
  })

  test('returns null for an update that changed nothing', () => {
    expect(
      buildAuditEvent({
        ...base,
        action: 'update',
        before: { name: 'Natal' },
        after: { name: 'Natal' }
      })
    ).toBeNull()
  })

  test('keeps a removal without an after', () => {
    expect(
      buildAuditEvent({ ...base, action: 'remove', before: { name: 'Natal' } })
    ).toMatchObject({ before: { name: 'Natal' }, after: null })
  })
})

describe('formatAuditTime', () => {
  test('marks a time past midnight with the next day', () => {
    expect(formatAuditTime(8 * 60)).toBe('08:00')
    expect(formatAuditTime(1440 + 2 * 60)).toBe('02:00 (+1)')
    expect(formatAuditTime(null)).toBeNull()
  })
})

describe('formatAuditPairs', () => {
  test('joins the pairs and returns null without any', () => {
    expect(
      formatAuditPairs([
        { entry: 480, exit: 720 },
        { entry: 780, exit: 1020 }
      ])
    ).toBe('08:00–12:00, 13:00–17:00')
    expect(formatAuditPairs([])).toBeNull()
  })
})

describe('formatAuditPeriod', () => {
  test('shows a single date once', () => {
    expect(formatAuditPeriod('2026-12-01', '2026-12-01')).toBe('01/12/2026')
    expect(formatAuditPeriod('2026-12-01', '2026-12-05')).toBe(
      '01/12/2026 a 05/12/2026'
    )
  })
})

describe('toRowSnapshot', () => {
  test('leaves out the ids and timestamps and turns dates into text', () => {
    expect(
      toRowSnapshot({
        id: 'id',
        companyId: 'company-id',
        createdAt: new Date(),
        updatedAt: new Date(),
        startDate: '2026-01-01',
        dailyLimit: 480,
        closedAt: new Date('2026-01-02T00:00:00.000Z')
      })
    ).toEqual({
      startDate: '2026-01-01',
      dailyLimit: 480,
      closedAt: '2026-01-02T00:00:00.000Z'
    })
  })
})
