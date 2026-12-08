import { describe, expect, test } from 'vitest'

import { getPlaceholderName } from '@/models/user/utils'

import {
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

describe('parseAfd', () => {
  test('Parses each field of a punch record', () => {
    expect(parseAfd(createLine())).toEqual([
      {
        nsr: 344,
        registrationType: '3',
        date: '01102025',
        time: '0727',
        pis: '012345678901',
        hexadecimalCheckDigit: '687a'
      }
    ])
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
      deviceId
    })

    expect(punchRecord).toEqual({
      companyId,
      deviceId,
      pis: '012345678901',
      datetime: new Date('2025-12-31T23:59:00.000Z'),
      afdDatetime: new Date('2025-12-31T23:59:00.000Z'),
      nsr: 344,
      registrationType: '3',
      hexadecimalCheckDigit: '687a'
    })
  })
})

describe('parseAfdEmployeeRecords', () => {
  test('Parses the operation, the PIS and the name of an employee record', () => {
    expect(parseAfdEmployeeRecords(createEmployeeLine())).toEqual([
      { nsr: 125, operation: 'I', pis: '012345678901', name: 'Maria da Silva' }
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
      users: [{ pis: '000000000001' }],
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

    expect(user.name).toBe(getPlaceholderName('000000000003'))
  })

  test('Creates nothing when every PIS is saved', () => {
    const users = getFormerUsersToCreate({
      records: parseAfd(createLine()),
      employeeRecords: [],
      users: [{ pis: '012345678901' }],
      companyId
    })

    expect(users).toEqual([])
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
      filterDiscardedRecords(records, [{ pis: '012345678901', untilNsr: 15 }])
        .map(({ nsr }) => nsr)
        .toSorted((a, b) => a - b)
    ).toEqual([15, 20])
  })

  test('Keeps every punch of a PIS that was not discarded', () => {
    expect(filterDiscardedRecords(records, [])).toHaveLength(3)
  })

  test('Keeps every punch of a PIS discarded before the company had any', () => {
    expect(
      filterDiscardedRecords(records, [{ pis: '012345678901', untilNsr: null }])
    ).toHaveLength(3)
  })
})

describe('filterAfterDate', () => {
  const records = [
    { nsr: 1, date: '31122025' },
    { nsr: 2, date: '01012026' },
    { nsr: 3, date: '02012026' }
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
    { nsr: 1, date: '30122025' },
    { nsr: 2, date: '31122025' },
    { nsr: 3, date: '01012026' }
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
