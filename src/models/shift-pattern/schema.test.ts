import { describe, expect, test } from 'vitest'

import { createSchema, updateSchema } from './schema'

const COMPANY_ID = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'
const SHIFT_PATTERN_ID = '6f1f4b7e-3c2a-4d5b-9e8f-1a2b3c4d5e6f'

const DAY_TIMES = {
  day1Entry1: '08:00',
  day1Exit1: '12:00',
  day1Entry2: '13:00',
  day1Exit2: '16:20'
}

const parse = (
  data: Record<string, string>
): ReturnType<typeof createSchema.safeParse> =>
  createSchema.safeParse({
    companyId: COMPANY_ID,
    name: '6x1',
    startDate: '2026-01-01',
    cycleLength: '7',
    ...data
  })

const getIssues = (
  data: Record<string, string>
): { path: string; message: string }[] | undefined =>
  parse(data).error?.issues.map(({ path, message }) => ({
    path: path.join('.'),
    message
  }))

describe('createSchema', () => {
  test('Converts the times to minutes and leaves the days off empty', () => {
    const result = parse(DAY_TIMES)

    expect(result.data?.version.cycleLength).toBe(7)
    expect(result.data?.version.days).toHaveLength(7)
    expect(result.data?.version.days[0]).toEqual({
      cycleDay: 1,
      entry1: 480,
      exit1: 720,
      entry2: 780,
      exit2: 980,
      entry3: null,
      exit3: null,
      normalMinutes: null
    })
    expect(result.data?.version.days[6]).toEqual({
      cycleDay: 7,
      entry1: null,
      exit1: null,
      entry2: null,
      exit2: null,
      entry3: null,
      exit3: null,
      normalMinutes: null
    })
  })

  test('Ignores the days past the end of the cycle', () => {
    const result = parse({
      cycleLength: '2',
      ...DAY_TIMES,
      day3Entry1: '08:00'
    })

    expect(result.data?.version.days.map(({ cycleDay }) => cycleDay)).toEqual([
      1, 2
    ])
  })

  test('Takes whole weeks in a weekly pattern', () => {
    expect(
      getIssues({ ...DAY_TIMES, kind: 'weekly', cycleLength: '10' })
    ).toEqual([
      { path: 'cycleLength', message: 'A escala semanal tem semanas inteiras' }
    ])
    expect(
      parse({ ...DAY_TIMES, kind: 'weekly', cycleLength: '14' }).data
    ).toMatchObject({ kind: 'weekly', version: { cycleLength: 14 } })
  })

  test('Limits the cycle from 1 to 35 days', () => {
    expect(getIssues({ ...DAY_TIMES, cycleLength: '0' })).toEqual([
      { path: 'cycleLength', message: 'O ciclo deve ter pelo menos 1 dia' }
    ])
    expect(getIssues({ ...DAY_TIMES, cycleLength: '36' })).toEqual([
      { path: 'cycleLength', message: 'O ciclo deve ter no máximo 35 dias' }
    ])
    expect(getIssues({ ...DAY_TIMES, cycleLength: '1.5' })).toEqual([
      { path: 'cycleLength', message: 'Informe um número inteiro de dias' }
    ])
    expect(parse({ ...DAY_TIMES, cycleLength: '35' }).success).toBe(true)
  })

  test('Requires a name and a start date', () => {
    expect(getIssues({ ...DAY_TIMES, name: ' ', startDate: '' })).toEqual([
      { path: 'name', message: 'Informe o nome' },
      { path: 'startDate', message: 'Informe a data' }
    ])
  })

  test('Requires at least one workday', () => {
    expect(getIssues({})).toEqual([
      {
        path: 'day1Entry1',
        message: 'Informe os horários de pelo menos um dia de trabalho'
      }
    ])
  })

  test('Requires both times of a pair and the previous pair first', () => {
    expect(getIssues({ ...DAY_TIMES, day2Entry1: '07:00' })).toEqual([
      { path: 'day2Exit1', message: 'Informe a saída' }
    ])
    expect(
      getIssues({ ...DAY_TIMES, day3Entry2: '13:00', day3Exit2: '17:00' })
    ).toEqual([
      {
        path: 'day3Entry2',
        message: 'Preencha os horários anteriores primeiro'
      }
    ])
  })

  test('Reads a time before the previous one as past midnight', () => {
    const result = parse({
      cycleLength: '2',
      day1Entry1: '19:00',
      day1Exit1: '23:00',
      day1Entry2: '00:00',
      day1Exit2: '07:00'
    })

    expect(result.data?.version.days[0]).toMatchObject({
      entry1: 1140,
      exit1: 1380,
      entry2: 1440,
      exit2: 1860
    })
  })

  test('Crosses midnight only once a day and keeps the day under 24 hours', () => {
    expect(
      getIssues({
        day1Entry1: '19:00',
        day1Exit1: '02:00',
        day1Entry2: '01:00',
        day1Exit2: '03:00'
      })
    ).toEqual([
      { path: 'day1Entry2', message: 'Horário deve ser depois do anterior' }
    ])
    expect(
      getIssues({
        day1Entry1: '08:00',
        day1Exit1: '12:00',
        day1Entry2: '13:00',
        day1Exit2: '08:00'
      })
    ).toEqual([
      {
        path: 'day1Exit2',
        message: 'A jornada do dia deve durar menos de 24 horas'
      }
    ])
    expect(
      getIssues({ ...DAY_TIMES, day1Entry2: '12:00', day1Exit2: '16:00' })
    ).toEqual([
      { path: 'day1Entry2', message: 'Horário deve ser depois do anterior' }
    ])
  })

  test('Requires the next day to start after a night shift ends', () => {
    expect(
      getIssues({
        cycleLength: '2',
        day1Entry1: '19:00',
        day1Exit1: '07:00',
        day2Entry1: '06:00',
        day2Exit1: '12:00'
      })
    ).toEqual([
      {
        path: 'day2Entry1',
        message: 'A entrada deve ser depois da última saída do dia anterior'
      }
    ])
    expect(
      getIssues({
        cycleLength: '2',
        day1Entry1: '19:00',
        day1Exit1: '07:00',
        day2Entry1: '07:00',
        day2Exit1: '12:00'
      })
    ).toBeUndefined()
  })

  test('Wraps the night shift of the last day into the first one', () => {
    expect(
      getIssues({
        cycleLength: '2',
        day1Entry1: '06:00',
        day1Exit1: '12:00',
        day2Entry1: '19:00',
        day2Exit1: '07:00'
      })
    ).toEqual([
      {
        path: 'day1Entry1',
        message: 'A entrada deve ser depois da última saída do dia anterior'
      }
    ])
  })
})

describe('createSchema with the holidays of the 12x36', () => {
  test('Covers the holidays by the pay of a 12x36 by default', () => {
    expect(
      parse({ ...DAY_TIMES, monthlyCompensation: 'true' }).data
    ).toMatchObject({ monthlyCompensation: true, compensatedHolidays: true })
    expect(
      parse({
        ...DAY_TIMES,
        monthlyCompensation: 'true',
        compensatedHolidays: 'false'
      }).data
    ).toMatchObject({ monthlyCompensation: true, compensatedHolidays: false })
  })

  test('Leaves the holidays uncovered on a pattern without the 12x36', () => {
    expect(
      parse({ ...DAY_TIMES, compensatedHolidays: 'true' }).data
    ).toMatchObject({ monthlyCompensation: false, compensatedHolidays: false })
  })

  test('Keeps the daily limit of the pattern, except in the one compensated in the month', () => {
    expect(parse(DAY_TIMES).data).toMatchObject({ dailyLimit: null })
    expect(parse({ ...DAY_TIMES, dailyLimit: '08:48' }).data).toMatchObject({
      dailyLimit: 528
    })
    expect(
      parse({ ...DAY_TIMES, dailyLimit: '08:48', monthlyCompensation: 'true' })
        .data
    ).toMatchObject({ dailyLimit: null })
    expect(parse({ ...DAY_TIMES, dailyLimit: '00:00' }).success).toBe(false)
  })
})

describe('createSchema with the end of the pattern', () => {
  test('Leaves the end empty by default', () => {
    expect(parse(DAY_TIMES).data?.endDate).toBeNull()
  })

  test('Requires the version to start by the end', () => {
    expect(parse({ ...DAY_TIMES, endDate: '2026-01-01' }).data?.endDate).toBe(
      '2026-01-01'
    )
    expect(getIssues({ ...DAY_TIMES, endDate: '2025-12-31' })).toEqual([
      {
        path: 'startDate',
        message: 'A versão deve começar até o fim da escala'
      }
    ])
  })
})

describe('updateSchema', () => {
  test('Keeps the version id, or leaves it out for a new version', () => {
    const data = {
      id: SHIFT_PATTERN_ID,
      companyId: COMPANY_ID,
      name: '6x1',
      startDate: '2026-01-01',
      cycleLength: '7',
      ...DAY_TIMES
    }

    expect(
      updateSchema.parse({ ...data, versionId: SHIFT_PATTERN_ID }).version.id
    ).toBe(SHIFT_PATTERN_ID)
    expect(updateSchema.parse(data).version.id).toBeUndefined()
  })
})

const variantDay = (
  entry1: string,
  exit1: string,
  normal = ''
): Record<string, string | number> => ({
  cycleDay: 1,
  entry1,
  exit1,
  entry2: '',
  exit2: '',
  entry3: '',
  exit3: '',
  normal
})

const normalOf = (value: string): number | null | undefined =>
  parse({ ...DAY_TIMES, day1Normal: value }).data?.version.days[0].normalMinutes

const withMonth = (startDate: string, endDate: string): string =>
  JSON.stringify([
    {
      startDay: 1,
      endDay: 10,
      months: [{ month: '2027-03', startDate, endDate }]
    }
  ])

const MORNING_VARIANT = variantDay('07:00', '17:00')

describe('createSchema with the normal load', () => {
  test('Keeps the normal load below the times, and none when it takes them all', () => {
    expect(normalOf('07:00')).toBe(420)
    expect(normalOf('07:20')).toBeNull()
    expect(normalOf('')).toBeNull()
  })

  test('Refuses a normal load above the times of the day or of zero', () => {
    expect(getIssues({ ...DAY_TIMES, day1Normal: '08:00' })).toEqual([
      {
        path: 'day1Normal',
        message: 'A carga normal não pode passar do horário do dia'
      }
    ])
    expect(getIssues({ ...DAY_TIMES, day1Normal: '00:00' })).toEqual([
      { path: 'day1Normal', message: 'Informe uma carga normal maior que zero' }
    ])
  })
})

describe('createSchema with periods and the monthly rotation', () => {
  test('Saves the periods with their months and the times of each period and stage', () => {
    const result = parse({
      ...DAY_TIMES,
      rotationStages: '2',
      periods: JSON.stringify([
        {
          startDay: 27,
          endDay: 10,
          months: [
            { month: '2027-12', startDate: '2027-12-23', endDate: '2028-01-08' }
          ]
        }
      ]),
      variants: JSON.stringify([
        {
          period: 1,
          stage: null,
          days: [variantDay('07:00', '17:00', '08:00')]
        },
        { period: null, stage: 2, days: [variantDay('12:00', '20:00')] }
      ])
    })

    expect(result.data?.version).toMatchObject({
      rotationStages: 2,
      periods: [
        {
          position: 1,
          startDay: 27,
          endDay: 10,
          months: [
            {
              month: '2027-12-01',
              startDate: '2027-12-23',
              endDate: '2028-01-08'
            }
          ]
        }
      ],
      variantDays: [
        {
          period: 1,
          stage: null,
          cycleDay: 1,
          entry1: 420,
          exit1: 1020,
          normalMinutes: 480
        },
        { period: null, stage: 2, cycleDay: 1, entry1: 720, exit1: 1200 }
      ]
    })
  })

  test('Refuses periods that take the whole month or share days', () => {
    expect(
      getIssues({
        ...DAY_TIMES,
        periods: JSON.stringify([{ startDay: 1, endDay: 31 }])
      })
    ).toEqual([
      {
        path: 'periods',
        message: 'Período 1: o período não pode ocupar o mês inteiro'
      }
    ])
    expect(
      getIssues({
        ...DAY_TIMES,
        periods: JSON.stringify([
          { startDay: 27, endDay: 10 },
          { startDay: 5, endDay: 15 }
        ])
      })
    ).toEqual([
      {
        path: 'periods',
        message: 'Período 2: o período tem dias de outro período'
      }
    ])
  })

  test('Refuses the dates of a month that end before the start or start out of the month', () => {
    expect(
      getIssues({
        ...DAY_TIMES,
        periods: withMonth('2027-03-10', '2027-03-01')
      })
    ).toEqual([
      {
        path: 'periods',
        message: 'Período 1: em 03/2027, o fim deve ser a partir do início'
      }
    ])
    expect(
      getIssues({
        ...DAY_TIMES,
        periods: withMonth('2027-01-30', '2027-03-01')
      })
    ).toEqual([
      {
        path: 'periods',
        message:
          'Período 1: em 03/2027, o período deve começar no mês ou no anterior'
      }
    ])
    expect(
      parse({
        ...DAY_TIMES,
        periods: withMonth('2027-02-26', '2027-03-08'),
        variants: JSON.stringify([
          { period: 1, stage: null, days: [MORNING_VARIANT] }
        ])
      }).success
    ).toBe(true)
  })

  test('Refuses a period without times of its own, but takes the ones of a single stage', () => {
    const data = {
      ...DAY_TIMES,
      rotationStages: '2',
      periods: JSON.stringify([
        { startDay: 1, endDay: 10 },
        { startDay: 11, endDay: 26 }
      ])
    }
    const firstPeriod = { period: 1, stage: null, days: [MORNING_VARIANT] }

    expect(
      getIssues({
        ...data,
        variants: JSON.stringify([
          firstPeriod,
          { period: null, stage: 2, days: [MORNING_VARIANT] }
        ])
      })
    ).toEqual([
      {
        path: 'periods',
        message:
          'Período 2: adicione um horário próprio para o período ou remova-o'
      }
    ])
    expect(
      parse({
        ...data,
        variants: JSON.stringify([
          firstPeriod,
          { period: 2, stage: 2, days: [MORNING_VARIANT] }
        ])
      }).success
    ).toBe(true)
  })

  test('Refuses times of a period or a stage that does not exist, and a workday left out', () => {
    expect(
      getIssues({
        ...DAY_TIMES,
        variants: JSON.stringify([
          { period: 1, stage: null, days: [MORNING_VARIANT] }
        ])
      })
    ).toEqual([
      {
        path: 'variants',
        message: 'Período 1: o período não existe mais: escolha outro'
      }
    ])
    expect(
      getIssues({
        ...DAY_TIMES,
        rotationStages: '2',
        variants: JSON.stringify([
          { period: null, stage: 3, days: [MORNING_VARIANT] }
        ])
      })
    ).toEqual([
      {
        path: 'variants',
        message: 'Etapa C: a etapa não existe no revezamento: escolha outra'
      }
    ])
    expect(
      getIssues({
        ...DAY_TIMES,
        rotationStages: '2',
        variants: JSON.stringify([{ period: null, stage: 2, days: [] }])
      })
    ).toEqual([
      {
        path: 'variants',
        message: 'Etapa B: informe os horários de todos os dias de trabalho'
      }
    ])
  })

  test('Limits the rotation from 2 to 6 stages', () => {
    expect(getIssues({ ...DAY_TIMES, rotationStages: '1' })).toEqual([
      {
        path: 'rotationStages',
        message: 'O revezamento deve ter de 2 a 6 etapas'
      }
    ])
  })
})
