import { describe, expect, test } from 'vitest'

import type { TUserWithOrganization } from '@/models/user/types'

import { buildEmployeeListRows } from './utils'

const user = (
  overrides: Partial<TUserWithOrganization> = {}
): TUserWithOrganization =>
  ({
    id: 'user-1',
    payrollNumber: '12',
    name: 'Ana',
    cpf: '12345678901',
    pis: '012345678901',
    position: 'Caixa',
    payrollPositionActive: true,
    department: 'Frente de loja',
    status: 'registered',
    contractType: 'full-time',
    untrackedReason: null,
    admissionDate: new Date('2024-03-05T00:00:00Z'),
    dismissalDate: null,
    dismissalReason: null,
    groupIds: [],
    jobFunctions: [],
    ...overrides
  }) as TUserWithOrganization

const build = (
  users: TUserWithOrganization[],
  overrides: Partial<Parameters<typeof buildEmployeeListRows>[0]> = {}
): ReturnType<typeof buildEmployeeListRows> =>
  buildEmployeeListRows({
    users,
    groups: [],
    jobFunctions: [],
    shiftPatterns: [],
    assignments: [],
    today: '2026-12-11',
    ...overrides
  })

describe('buildEmployeeListRows', () => {
  test('keeps the registration data, with the admission date as YYYY-MM-DD', () => {
    const [row] = build([user()])

    expect(row).toMatchObject({
      payrollNumber: '12',
      cpf: '12345678901',
      pis: '012345678901',
      position: 'Caixa',
      admissionDate: '2024-03-05',
      otherFunctions: [],
      groups: [],
      shiftPatterns: []
    })
  })

  test('keeps the dismissal date and reason', () => {
    const [row] = build([
      user({
        status: 'dismissed',
        dismissalDate: '2026-10-31',
        dismissalReason: 'resignation'
      })
    ])

    expect(row).toMatchObject({
      dismissalDate: '2026-10-31',
      dismissalReason: 'resignation'
    })
  })

  test('lists only the active functions besides the payroll position', () => {
    const [row] = build(
      [
        user({
          jobFunctions: [
            { jobFunctionId: 'cashier', active: true },
            { jobFunctionId: 'stocker', active: true },
            { jobFunctionId: 'baker', active: false }
          ]
        })
      ],
      {
        jobFunctions: [
          { id: 'cashier', name: 'Caixa', level: 1 },
          { id: 'stocker', name: 'Repositor', level: 2 },
          { id: 'baker', name: 'Padeiro', level: 3 }
        ]
      }
    )

    expect(row.otherFunctions).toEqual(['Repositor'])
  })

  test('names the groups by their path, sorted', () => {
    const [row] = build([user({ groupIds: ['bakery', 'cashiers'] })], {
      groups: [
        { id: 'store', name: 'Loja', parentId: null },
        { id: 'cashiers', name: 'Caixas', parentId: 'store' },
        { id: 'bakery', name: 'Padaria', parentId: null }
      ]
    })

    expect(row.groups).toEqual(['Loja › Caixas', 'Padaria'])
  })

  test('lists the schedules in effect today, without the ended or future ones', () => {
    const [first, second] = build([user(), user({ id: 'user-2' })], {
      shiftPatterns: [
        { id: 'six-one', name: '6x1' },
        { id: 'five-two', name: '5x2' },
        { id: 'night', name: 'Noturno' }
      ],
      assignments: [
        {
          userId: 'user-1',
          shiftPatternId: 'six-one',
          startDate: '2026-01-01',
          endDate: null
        },
        {
          userId: 'user-1',
          shiftPatternId: 'night',
          startDate: '2026-12-11',
          endDate: '2026-12-11'
        },
        {
          userId: 'user-1',
          shiftPatternId: 'five-two',
          startDate: '2025-01-01',
          endDate: '2025-12-31'
        },
        {
          userId: 'user-1',
          shiftPatternId: 'five-two',
          startDate: '2026-12-12',
          endDate: null
        },
        {
          userId: 'user-2',
          shiftPatternId: 'five-two',
          startDate: '2026-01-01',
          endDate: null
        }
      ]
    })

    expect(first.shiftPatterns).toEqual(['6x1', 'Noturno'])
    expect(second.shiftPatterns).toEqual(['5x2'])
  })
})
