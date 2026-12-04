import { describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import {
  filterUsers,
  filterUsersByOrganization,
  findTerminationContract,
  getContracts,
  getPositions,
  isWithinReadmissionDays,
  resolveOrganizationFilters
} from './utils'

const users = [
  {
    name: 'João Conceição',
    position: 'Caixa',
    status: 'registered',
    contractType: 'full-time'
  },
  {
    name: 'Maria Souza',
    position: 'Repositor',
    status: 'probation',
    contractType: 'apprentice'
  },
  {
    name: 'José Antônio',
    position: 'Caixa',
    status: 'on-leave',
    contractType: 'untracked'
  },
  {
    name: 'Ana Lima',
    position: null,
    status: 'dismissed',
    contractType: 'untracked'
  }
]

const names = (filtered: typeof users): string[] =>
  filtered.map(({ name }) => name)

describe('filterUsers', () => {
  test('Hides the dismissed users when no status is given', () => {
    expect(names(filterUsers(users, {}))).toEqual([
      'João Conceição',
      'Maria Souza',
      'José Antônio'
    ])
  })

  test('Shows the dismissed users when their status is given', () => {
    expect(names(filterUsers(users, { status: 'dismissed' }))).toEqual([
      'Ana Lima'
    ])
  })

  test('Shows every user when all the statuses are asked', () => {
    expect(filterUsers(users, { status: 'all' })).toHaveLength(users.length)
  })

  test('Matches part of the name ignoring accents and case', () => {
    expect(names(filterUsers(users, { name: 'CONCEICAO' }))).toEqual([
      'João Conceição'
    ])
    expect(names(filterUsers(users, { name: 'jose ant' }))).toEqual([
      'José Antônio'
    ])
  })

  test('Keeps only the users of the given contract type', () => {
    expect(names(filterUsers(users, { contractType: 'untracked' }))).toEqual([
      'José Antônio'
    ])
    expect(
      names(filterUsers(users, { status: 'all', contractType: 'untracked' }))
    ).toEqual(['José Antônio', 'Ana Lima'])
  })

  test('Combines the name, position and status filters', () => {
    expect(
      names(
        filterUsers(users, {
          name: 'jo',
          position: 'Caixa',
          status: 'on-leave'
        })
      )
    ).toEqual(['José Antônio'])
  })
})

describe('getPositions', () => {
  test('Lists each position once, sorted, without the empty ones', () => {
    expect(
      getPositions([...users, { position: 'Açougueiro' }, { position: '  ' }])
    ).toEqual(['Açougueiro', 'Caixa', 'Repositor'])
  })
})

const organization = {
  groups: [
    { id: 'replenishment', name: 'Reposição', parentId: null },
    { id: 'cereals', name: 'Cereais', parentId: 'replenishment' },
    { id: 'cashier', name: 'Caixa', parentId: null }
  ],
  jobFunctions: [
    { id: 'stocker', name: 'Repositor', level: 1 },
    { id: 'operator', name: 'Operador de caixa', level: 2 }
  ]
}

const organizedUsers = [
  {
    name: 'Carla',
    position: 'Repositor',
    payrollPositionActive: true,
    groupIds: ['cereals'],
    jobFunctions: [{ jobFunctionId: 'operator', active: true }]
  },
  {
    name: 'Bruno',
    position: 'Repositor',
    payrollPositionActive: false,
    groupIds: ['replenishment'],
    jobFunctions: []
  },
  {
    name: 'Diana',
    position: 'Operador de caixa',
    payrollPositionActive: true,
    groupIds: ['cashier'],
    jobFunctions: [{ jobFunctionId: 'stocker', active: false }]
  }
]

const organizedNames = (filtered: typeof organizedUsers): string[] =>
  filtered.map(({ name }) => name)

describe('filterUsersByOrganization', () => {
  test('Includes the employees of the groups inside the given one', () => {
    expect(
      organizedNames(
        filterUsersByOrganization(
          organizedUsers,
          { groupId: 'replenishment' },
          organization
        )
      )
    ).toEqual(['Carla', 'Bruno'])
  })

  test('Matches the active functions, including the payroll position', () => {
    expect(
      organizedNames(
        filterUsersByOrganization(
          organizedUsers,
          { jobFunctionId: 'stocker' },
          organization
        )
      )
    ).toEqual(['Carla'])
    expect(
      organizedNames(
        filterUsersByOrganization(
          organizedUsers,
          { jobFunctionId: 'operator' },
          organization
        )
      )
    ).toEqual(['Carla', 'Diana'])
  })
})

describe('resolveOrganizationFilters', () => {
  test('Finds the group and the function by name, whatever the case', () => {
    expect(
      resolveOrganizationFilters(organization, {
        group: 'cereais',
        jobFunction: ' REPOSITOR '
      })
    ).toEqual({
      groupId: 'cereals',
      jobFunctionId: 'stocker',
      group: 'Cereais',
      jobFunction: 'Repositor'
    })
  })

  test('Ignores a name that no group or function has', () => {
    expect(
      resolveOrganizationFilters(organization, { group: 'Padaria' })
    ).toEqual({
      groupId: undefined,
      jobFunctionId: undefined,
      group: null,
      jobFunction: null
    })
  })
})

describe('isWithinReadmissionDays', () => {
  test('Accepts a readmission up to the 60th day after the dismissal', () => {
    expect(isWithinReadmissionDays('2024-01-31', '2024-03-31')).toBe(true)
    expect(isWithinReadmissionDays('2024-01-31', '2024-04-01')).toBe(false)
  })
})

describe('getContracts', () => {
  const user = {
    id: 'user',
    status: 'registered',
    admissionDate: dayjs('2024-05-01').toDate(),
    dismissalDate: null,
    dismissalReason: null
  } as User
  const contracts = getContracts(user, [
    {
      admissionDate: '2023-06-01',
      dismissalDate: '2024-03-31',
      dismissalReason: 'resignation'
    },
    {
      admissionDate: '2022-01-10',
      dismissalDate: '2023-02-28',
      dismissalReason: 'without-cause'
    }
  ])

  test('Lists the previous contracts by their dismissal and the current one last, each starting the bank after the first', () => {
    expect(
      contracts.map(({ user, start }) => [
        user.status,
        user.dismissalDate,
        user.dismissalReason,
        start
      ])
    ).toEqual([
      ['dismissed', '2023-02-28', 'without-cause', null],
      ['dismissed', '2024-03-31', 'resignation', '2023-06-01'],
      ['registered', null, null, '2024-05-01']
    ])
  })

  test('Finds the contract a termination closed', () => {
    expect(
      findTerminationContract(contracts, '2024-03-31').user.dismissalDate
    ).toBe('2024-03-31')
    expect(
      findTerminationContract(contracts, '2024-08-15').user.dismissalDate
    ).toBeNull()
  })
})
