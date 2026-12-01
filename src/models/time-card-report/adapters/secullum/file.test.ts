// @vitest-environment node

import { describe, expect, test } from 'vitest'

import {
  InvalidExcelFileError,
  ReportSchedulePairsError
} from '@/models/time-card-report/errors'
import type { TTimeCardReport } from '@/models/time-card-report/types'
import {
  createDayRow,
  createEmployee,
  createReportFile,
  createReportRows,
  type TRow
} from '@/tests/_utils/secullum-report'

import { extractPeriod, extractReport, readRows, toPunchMinutes } from './file'

const workDay = (weekday: string): Record<string, string> => ({
  [`${weekday}Entry1`]: '07:00',
  [`${weekday}Exit1`]: '11:00',
  [`${weekday}Entry2`]: '13:00',
  [`${weekday}Exit2`]: '16:20',
  [`${weekday}Entry3`]: '',
  [`${weekday}Exit3`]: ''
})

const extract = async (rows: TRow[]): Promise<TTimeCardReport> =>
  extractReport(await readRows(createReportFile(rows)))

describe('readRows', () => {
  test('Reads the first sheet as rows of trimmed cells', async () => {
    const rows = await readRows(
      createReportFile([['CARTÃO PONTO'], ['Empresa', ' Supermercado Teste ']])
    )

    expect(rows).toEqual([
      ['CARTÃO PONTO', null],
      ['Empresa', 'Supermercado Teste']
    ])
  })
})

describe('extractPeriod', () => {
  test('Extracts the period of the report', async () => {
    const rows = await readRows(createReportFile(createReportRows()))

    expect(extractPeriod(rows)).toEqual({
      startDate: '2025-10-01',
      endDate: '2025-10-31'
    })
  })
})

describe('toPunchMinutes', () => {
  test('Moves to the next day a time that lands closer to the previous one after midnight', () => {
    expect(toPunchMinutes(['22:00', '23:30', '0:30', '5:00'])).toEqual([
      1320, 1410, 1470, 1740
    ])
  })

  test('Keeps on the day a time typed a little before the previous one', () => {
    expect(toPunchMinutes(['11:03', '11:00*', '13:05', '16:38'])).toEqual([
      663, 660, 785, 998
    ])
  })
})

describe('extractReport', () => {
  test('Extracts the company by its labels', async () => {
    const { company } = await extract(createReportRows())

    expect(company).toEqual({
      name: 'Supermercado Teste',
      cpfCnpj: '11222333000181',
      registration: '123456'
    })
  })

  test('Reads the labels printed with a colon', async () => {
    const { company, users } = await extract(
      createReportRows({ labelSuffix: ':' })
    )

    expect(company.registration).toBe('123456')
    expect(users[0]).toMatchObject({ name: 'Maria Teste', payrollNumber: '7' })
  })

  test('Leaves the CNPJ empty when it is invalid', async () => {
    const { company } = await extract(
      createReportRows({ cnpj: '11.222.333/0001-82' })
    )

    expect(company.cpfCnpj).toBe('')
  })

  test('Extracts each user, leaving out the fields the report does not print', async () => {
    const { users } = await extract(
      createReportRows({
        employees: [
          createEmployee(),
          createEmployee({ name: 'João Teste', registration: '43', days: [] })
        ]
      })
    )

    expect(users).toEqual([
      {
        department: 'Frente de loja',
        position: 'Caixa',
        admissionDate: new Date('2025-08-15T00:00:00.000Z'),
        payrollNumber: '7',
        cpf: '52998224725',
        name: 'Maria Teste'
      },
      expect.objectContaining({ name: 'João Teste', registration: '43' })
    ])
  })

  test('Leaves the CPF and the admission date empty when they are invalid', async () => {
    const { users } = await extract(
      createReportRows({
        employees: [
          createEmployee({ cpf: '529.982.247-26', admissionDate: '--/--/----' })
        ]
      })
    )

    expect(users[0]).toMatchObject({ cpf: null, admissionDate: null })
  })

  test('Extracts the punch records from the pair columns with the motive of the included ones', async () => {
    const { punchRecords } = await extract(
      createReportRows({
        employees: [
          createEmployee(),
          createEmployee({
            name: 'João Teste',
            days: [['03/10/25 - sex', '8:00']],
            occurrences: []
          })
        ]
      })
    )

    expect(punchRecords).toEqual([
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-01T07:27:00.000Z'),
        afdDatetime: new Date('2025-10-01T07:27:00.000Z'),
        reason: null
      },
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-01T12:00:00.000Z'),
        afdDatetime: new Date('2025-10-01T12:00:00.000Z'),
        reason: null
      },
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-01T13:00:00.000Z'),
        afdDatetime: null,
        reason: 'Esquecimento'
      },
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-01T17:02:00.000Z'),
        afdDatetime: new Date('2025-10-01T17:02:00.000Z'),
        reason: null
      },
      {
        userName: 'João Teste',
        datetime: new Date('2025-10-03T08:00:00.000Z'),
        afdDatetime: new Date('2025-10-03T08:00:00.000Z'),
        reason: null
      }
    ])
  })

  test('Ignores the times of the totals columns', async () => {
    const days = [
      createDayRow('01/10/25 - qua', {
        'Ent. 1': '8:00',
        Carga: '07:20',
        'Ex60%': '10:00'
      })
    ]
    const { punchRecords } = await extract(
      createReportRows({
        employees: [createEmployee({ days, occurrences: [] })]
      })
    )

    expect(punchRecords.map(({ datetime }) => datetime)).toEqual([
      new Date('2025-10-01T08:00:00.000Z')
    ])
  })

  test('Reads the third pair after the totals columns and the punches after midnight', async () => {
    const days = [
      createDayRow('01/10/25 - qua', {
        'Ent. 1': '18:00',
        'Saí. 1': '20:00',
        'Ent. 2': '20:30',
        'Saí. 2': '23:00',
        'Ent. 3': '23:30',
        'Saí. 3': '2:00*'
      })
    ]
    const { punchRecords } = await extract(
      createReportRows({
        employees: [
          createEmployee({
            days,
            occurrences: [['02/10/2025', '2:00', 'I', 'Bateu errado']]
          })
        ]
      })
    )

    expect(punchRecords.at(-1)).toEqual({
      userName: 'Maria Teste',
      datetime: new Date('2025-10-02T02:00:00.000Z'),
      afdDatetime: null,
      reason: 'Bateu errado'
    })
  })

  test('Reads the holiday rows and their punches', async () => {
    const days = [
      ['12/10/25 - feri', '8:00*', '12:00'],
      createDayRow('15/11/25 - feri', {
        'Ent. 1': 'Feriado',
        'Saí. 1': 'Feriado'
      }),
      createDayRow('02/11/25 - dom', { 'Ent. 1': 'Feriado' })
    ]
    const { punchRecords, holidays } = await extract(
      createReportRows({
        employees: [
          createEmployee({
            days,
            occurrences: [['12/10/2025', '8:00', 'I', 'Esquecimento']]
          }),
          createEmployee({
            name: 'João Teste',
            days: [['12/10/25 - feri', 'Feriado']],
            occurrences: []
          })
        ]
      })
    )

    expect(holidays).toEqual(['2025-10-12', '2025-11-02', '2025-11-15'])
    expect(punchRecords).toMatchObject([
      {
        datetime: new Date('2025-10-12T08:00:00.000Z'),
        afdDatetime: null,
        reason: 'Esquecimento'
      },
      { datetime: new Date('2025-10-12T12:00:00.000Z'), reason: null }
    ])
  })

  test('Extracts the disregarded punches, taking the date of the row above', async () => {
    const { disregardedRecords } = await extract(
      createReportRows({
        employees: [
          createEmployee({
            occurrences: [
              ['01/10/2025', '13:00', 'I', 'Esquecimento'],
              [null, '12:01', 'D', 'Batida duplicada'],
              ['03/10/2025', '7:30', 'D', null]
            ]
          })
        ]
      })
    )

    expect(disregardedRecords).toEqual([
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-01T12:01:00.000Z'),
        reason: 'Batida duplicada'
      },
      {
        userName: 'Maria Teste',
        datetime: new Date('2025-10-03T07:30:00.000Z'),
        reason: null
      }
    ])
  })

  test('Extracts the schedule of each user from the start of the period', async () => {
    const { schedules } = await extract(
      createReportRows({
        employees: [
          createEmployee(),
          createEmployee({
            name: 'João Teste',
            schedule: [
              ['SEG', '22:00', '23:30'],
              ['DOM', '6:00', '10:00', '10:15', '12:00', '13:00', '14:00']
            ]
          })
        ]
      })
    )

    expect(schedules).toEqual([
      {
        userName: 'Maria Teste',
        startDate: '2025-10-01',
        ...workDay('monday'),
        ...workDay('tuesday'),
        ...workDay('wednesday'),
        ...workDay('thursday'),
        ...workDay('friday'),
        ...workDay('saturday'),
        sundayEntry1: '',
        sundayExit1: '',
        sundayEntry2: '',
        sundayExit2: '',
        sundayEntry3: '',
        sundayExit3: ''
      },
      {
        userName: 'João Teste',
        startDate: '2025-10-01',
        mondayEntry1: '22:00',
        mondayExit1: '23:30',
        mondayEntry2: '',
        mondayExit2: '',
        mondayEntry3: '',
        mondayExit3: '',
        sundayEntry1: '06:00',
        sundayExit1: '10:00',
        sundayEntry2: '10:15',
        sundayExit2: '12:00',
        sundayEntry3: '13:00',
        sundayExit3: '14:00'
      }
    ])
  })

  test('Skips the users without the schedule block', async () => {
    const { schedules } = await extract(
      createReportRows({ employees: [createEmployee({ schedule: [] })] })
    )

    expect(schedules).toEqual([])
  })

  test('Throws ReportSchedulePairsError when a day of the schedule has more than 3 pairs', async () => {
    const rows = createReportRows().map((row) =>
      row.includes('Sai3') ? [...row, 'Ent4', 'Sai4'] : row
    )
    const mondayRow = rows.findIndex((row) => row.includes('SEG'))
    rows[mondayRow] = [...rows[mondayRow], null, null, '18:00', '19:00']

    await expect(extract(rows)).rejects.toBeInstanceOf(ReportSchedulePairsError)
  })

  test('Throws InvalidExcelFileError when an employee has no name', async () => {
    const rows = createReportRows().filter((row) => row[0] !== 'Nome')

    await expect(extract(rows)).rejects.toBeInstanceOf(InvalidExcelFileError)
  })

  test('Throws InvalidExcelFileError when the file has another layout', async () => {
    await expect(extract([['Relatório'], ['Outro']])).rejects.toBeInstanceOf(
      InvalidExcelFileError
    )
  })
})
