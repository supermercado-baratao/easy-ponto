import { describe, expect, test } from 'vitest'

import { getPlaceholderName } from '@/models/user/utils'

import { DeviceUserWithoutCpfError, UnknownAfdPunchError } from '../errors'
import {
  assertNoMissingCpf,
  filterAfterDate,
  filterBeforeDate,
  filterDiscardedRecords,
  getFormerUsersToCreate,
  mapParsedAfdToPunchRecordCreateMany,
  parseAfd,
  parseAfdEmployeeRecords
} from './afd'

// The device ends each AFD line with `\r\n`
const createLine = ({
  nsr = 344,
  date = '01102025',
  time = '0727',
  pis = '012345678901'
} = {}): string =>
  `${nsr.toString().padStart(9, '0')}3${date}${time}${pis}687a\r`

const createEmployeeLine = ({
  nsr = 125,
  operation = 'I',
  pis = '012345678901',
  name = 'Maria da Silva'
} = {}): string =>
  `${nsr.toString().padStart(9, '0')}5130220231555${operation}${pis}${name.padEnd(52)}1abc12345678901c3d4\r`

// The layout of Portaria 671, where the CPF takes the last 11 of the 12 digits
const createCpfLine = (datetime = '2026-12-21T16:57:00-0300'): string =>
  `0000003443${datetime}052998224725687a\r`

const createCpfEmployeeLine = (name = 'Maria da Silva'): string =>
  `00000012552026-12-21T16:57:00-0300I052998224725${name.padEnd(52)}1abc12345678901c3d4\r`

describe('parseAfd', () => {
  test('Parses each field of a punch record', () => {
    expect(parseAfd(createLine())).toEqual([
      {
        nsr: 344,
        registrationType: '3',
        date: '2025-10-01',
        time: '07:27',
        pis: '012345678901',
        cpf: null,
        hexadecimalCheckDigit: '687a'
      }
    ])
  })

  test('Parses a punch of Portaria 671, with the CPF and the time of the clock', () => {
    expect(parseAfd(createCpfLine())).toEqual([
      {
        nsr: 344,
        registrationType: '3',
        date: '2026-12-21',
        time: '16:57',
        pis: null,
        cpf: '52998224725',
        hexadecimalCheckDigit: '687a'
      }
    ])
  })

  test.each([
    ['a layout it does not know', `${createCpfLine().slice(0, -1)}00\r`],
    ['an impossible date', createLine({ date: '32102025' })],
    ['an impossible time', createCpfLine('2026-12-21T25:00:00-0300')],
    ['a REP-P', `0000003447${'0'.repeat(127)}\r`]
  ])('Refuses a punch of %s instead of leaving it out', (_, line) => {
    expect(() => parseAfd([createLine(), line].join('\n'))).toThrow(
      UnknownAfdPunchError
    )
  })

  test('Keeps the records in the file order', () => {
    const afd = [createLine({ nsr: 2 }), createLine({ nsr: 1 })].join('\n')

    expect(parseAfd(afd).map(({ nsr }) => nsr)).toEqual([2, 1])
  })

  test('Ignores the lines that are not punch records', () => {
    const header = `${'0'.repeat(9)}1${'9'.repeat(100)}\r`
    const afd = [header, createLine(), '', 'trailer\r'].join('\n')

    expect(parseAfd(afd)).toHaveLength(1)
  })

  test('Parses the lines the agent sends without the carriage return', () => {
    expect(parseAfd(createLine().slice(0, -1))).toHaveLength(1)
  })

  test('Returns no records for an empty file', () => {
    expect(parseAfd('')).toEqual([])
  })
})

describe('mapParsedAfdToPunchRecordCreateMany', () => {
  test('Converts the date and time to a UTC datetime', () => {
    const [record] = parseAfd(createLine({ date: '31122025', time: '2359' }))

    const companyId = crypto.randomUUID()
    const deviceId = crypto.randomUUID()

    const [punchRecord] = mapParsedAfdToPunchRecordCreateMany([record], {
      companyId,
      deviceId,
      users: [{ id: 'maria', pis: '012345678901', cpf: null }]
    })

    expect(punchRecord).toEqual({
      companyId,
      deviceId,
      userId: 'maria',
      datetime: new Date('2025-12-31T23:59:00.000Z'),
      afdDatetime: new Date('2025-12-31T23:59:00.000Z'),
      nsr: 344,
      registrationType: '3',
      hexadecimalCheckDigit: '687a'
    })
  })

  test('Gives the punches of both layouts to the same employee', () => {
    const records = parseAfd([createLine(), createCpfLine()].join('\n'))

    const punchRecords = mapParsedAfdToPunchRecordCreateMany(records, {
      companyId: crypto.randomUUID(),
      deviceId: crypto.randomUUID(),
      users: [{ id: 'maria', pis: '012345678901', cpf: '52998224725' }]
    })

    expect(punchRecords.map(({ userId }) => userId)).toEqual(['maria', 'maria'])
  })
})

describe('parseAfdEmployeeRecords', () => {
  test('Parses the operation, the PIS and the name of an employee record', () => {
    expect(parseAfdEmployeeRecords(createEmployeeLine())).toEqual([
      {
        nsr: 125,
        operation: 'I',
        pis: '012345678901',
        cpf: null,
        name: 'Maria da Silva'
      }
    ])
  })

  test('Parses the CPF of an employee record of Portaria 671', () => {
    expect(parseAfdEmployeeRecords(createCpfEmployeeLine())).toEqual([
      {
        nsr: 125,
        operation: 'I',
        pis: null,
        cpf: '52998224725',
        name: 'Maria da Silva'
      }
    ])
  })

  test('Ignores the punch records', () => {
    const afd = [createLine(), createEmployeeLine({ operation: 'E' })].join(
      '\n'
    )

    expect(
      parseAfdEmployeeRecords(afd).map(({ operation }) => operation)
    ).toEqual(['E'])
  })
})

describe('getFormerUsersToCreate', () => {
  const ana = { name: 'Ana', pis: null, cpf: null, status: 'registered' }
  const companyId = crypto.randomUUID()

  test('Creates one dismissed user per PIS that no saved user has', () => {
    const afd = [
      createLine({ nsr: 1, pis: '000000000001' }),
      createLine({ nsr: 2, pis: '000000000002' }),
      createLine({ nsr: 3, pis: '000000000002' })
    ].join('\n')

    const users = getFormerUsersToCreate({
      records: parseAfd(afd),
      employeeRecords: parseAfdEmployeeRecords(
        createEmployeeLine({ pis: '000000000002', name: 'Ana' })
      ),
      users: [{ ...ana, pis: '000000000001' }],
      companyId
    })

    expect(users).toHaveLength(1)
    expect(users[0]).toMatchObject({
      companyId,
      pis: '000000000002',
      name: 'Ana',
      cpf: null,
      authUserId: null,
      status: 'dismissed'
    })
  })

  test('Takes the name of the last employee record of the PIS', () => {
    const employeeRecords = parseAfdEmployeeRecords(
      [
        createEmployeeLine({ nsr: 30, operation: 'E', name: 'Ana Souza' }),
        createEmployeeLine({ nsr: 10, operation: 'I', name: 'Ana' }),
        createEmployeeLine({ nsr: 20, operation: 'A', name: 'Ana Lima' })
      ].join('\n')
    )

    const [user] = getFormerUsersToCreate({
      records: parseAfd(createLine()),
      employeeRecords,
      users: [],
      companyId
    })

    expect(user.name).toBe('Ana Souza')
  })

  test('Names a PIS without an employee record after the PIS', () => {
    const [user] = getFormerUsersToCreate({
      records: parseAfd(createLine({ pis: '000000000003' })),
      employeeRecords: [],
      users: [],
      companyId
    })

    expect(user.name).toBe(
      getPlaceholderName({ pis: '000000000003', cpf: null })
    )
  })

  test('Creates a dismissed user for a CPF nobody has', () => {
    const [user] = getFormerUsersToCreate({
      records: parseAfd(createCpfLine()),
      employeeRecords: [],
      users: [],
      companyId
    })

    expect(user).toMatchObject({
      pis: null,
      cpf: '52998224725',
      name: getPlaceholderName({ pis: null, cpf: '52998224725' }),
      status: 'dismissed'
    })
  })

  test('Refuses a CPF nobody has when an active employee of the same name has none', () => {
    expect(() =>
      getFormerUsersToCreate({
        records: parseAfd(createCpfLine()),
        employeeRecords: parseAfdEmployeeRecords(createCpfEmployeeLine('ANA')),
        users: [ana],
        companyId
      })
    ).toThrow(DeviceUserWithoutCpfError)
  })

  test('Creates nothing when every PIS is saved', () => {
    const users = getFormerUsersToCreate({
      records: parseAfd(createLine()),
      employeeRecords: [],
      users: [{ ...ana, pis: '012345678901' }],
      companyId
    })

    expect(users).toEqual([])
  })
})

describe('assertNoMissingCpf', () => {
  const joao = { name: 'João  da Silva', cpf: null, status: 'registered' }

  test('Compares the names without the case, the accents and the extra spaces', () => {
    expect(() =>
      assertNoMissingCpf([{ name: 'JOAO DA SILVA', pis: null }], [joao])
    ).toThrow(DeviceUserWithoutCpfError)
  })

  test.each([
    ['someone identified by the PIS', { pis: '1' }, joao],
    ['a dismissed employee', { pis: null }, { ...joao, status: 'dismissed' }],
    ['an employee with a CPF', { pis: null }, { ...joao, cpf: '52998224725' }]
  ])('Lets %s through', (_, documents, user) => {
    expect(() =>
      assertNoMissingCpf([{ name: joao.name, ...documents }], [user])
    ).not.toThrow()
  })
})

describe('filterDiscardedRecords', () => {
  const records = parseAfd(
    [
      createLine({ nsr: 10, pis: '012345678901' }),
      createLine({ nsr: 20, pis: '012345678901' }),
      createLine({ nsr: 15, pis: '098765432109' })
    ].join('\n')
  )

  test('Skips the punches of a discarded PIS up to the NSR of the discard', () => {
    expect(
      filterDiscardedRecords(records, [
        { pis: '012345678901', cpf: null, untilNsr: 15 }
      ])
        .map(({ nsr }) => nsr)
        .toSorted((a, b) => a - b)
    ).toEqual([15, 20])
  })

  test('Keeps every punch of a PIS that was not discarded', () => {
    expect(filterDiscardedRecords(records, [])).toHaveLength(3)
  })

  test('Keeps every punch of a PIS discarded before the company had any', () => {
    expect(
      filterDiscardedRecords(records, [
        { pis: '012345678901', cpf: null, untilNsr: null }
      ])
    ).toHaveLength(3)
  })
})

describe('filterAfterDate', () => {
  const records = [
    { nsr: 1, date: '2025-12-31' },
    { nsr: 2, date: '2026-01-01' },
    { nsr: 3, date: '2026-01-02' }
  ]

  test('Skips the punches after the end date, comparing across the years', () => {
    expect(
      filterAfterDate(records, '2026-01-01').map(({ nsr }) => nsr)
    ).toEqual([1, 2])
  })

  test('Keeps every punch without an end date', () => {
    expect(filterAfterDate(records, null)).toEqual(records)
  })
})

describe('filterBeforeDate', () => {
  const records = [
    { nsr: 1, date: '2025-12-30' },
    { nsr: 2, date: '2025-12-31' },
    { nsr: 3, date: '2026-01-01' }
  ]

  test('Skips the punches before the start date, comparing across the years', () => {
    expect(
      filterBeforeDate(records, '2025-12-31').map(({ nsr }) => nsr)
    ).toEqual([2, 3])
  })

  test('Keeps every punch without a start date', () => {
    expect(filterBeforeDate(records, null)).toEqual(records)
  })
})
