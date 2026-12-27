import { describe, expect, test } from 'vitest'

import type { PunchRecord } from '@/infra/database/types'
import type { TJourney } from '@/models/journey/types'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'

import type { TTimeSheetDay, TTimeSheetEmployee } from '../types'
import { buildAej, sanitizeText } from './aej'

const DEVICE_ID = 'relogio-atual'

const record = (
  datetime: string,
  fields: Partial<PunchRecord> = {}
): PunchRecord =>
  ({
    id: datetime,
    datetime: new Date(datetime),
    origin: 'device',
    deviceId: DEVICE_ID,
    reason: null,
    disregardedAt: null,
    disregardReason: null,
    ...fields
  }) as PunchRecord

const WORKDAY_PAIRS = [
  { entry: 480, exit: 720 },
  { entry: 780, exit: 1040 }
]

const schedule = (date: string, kind: TResolvedDay['kind']): TResolvedDay => ({
  date,
  kind,
  scheduledKind: kind,
  pairs: kind === 'work' ? WORKDAY_PAIRS : [],
  adjusted: false,
  usualMinutes: 0,
  normalMinutes: kind === 'work' ? sumPairs(WORKDAY_PAIRS) : 0,
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

const day = (
  date: string,
  {
    kind = 'workday',
    absence = 0,
    punchRecords = [],
    disregardedRecords = [],
    scheduleKind = 'work',
    preAssignedBreaks = [],
    exception = null
  }: {
    kind?: TJourney['kind']
    absence?: number
    punchRecords?: PunchRecord[]
    disregardedRecords?: PunchRecord[]
    scheduleKind?: TResolvedDay['kind']
    preAssignedBreaks?: TJourney['preAssignedBreaks']
    exception?: TJourney['exception']
  } = {}
): TTimeSheetDay =>
  ({
    date,
    punchRecords,
    disregardedRecords,
    journey: {
      kind,
      absence,
      preAssignedBreaks,
      exception,
      pairs: exception === 'schedule' ? WORKDAY_PAIRS : []
    } as TJourney,
    schedule: schedule(date, scheduleKind),
    justifications: []
  }) as TTimeSheetDay

const EMPLOYEE: TTimeSheetEmployee = {
  user: {
    id: 'user',
    name: 'Maria Teste',
    cpf: '52998224725',
    pis: '012345678901',
    admissionDate: null,
    contractType: 'full-time',
    untrackedReason: null,
    position: null
  },
  days: [
    day('2026-11-01', { kind: 'day-off', scheduleKind: 'off' }),
    day('2026-11-02', {
      punchRecords: [
        record('2026-11-02T08:01:00Z'),
        record('2026-11-02T12:00:00Z'),
        record('2026-11-02T13:00:00Z', {
          origin: 'included',
          reason: 'Esqueceu de bater'
        }),
        record('2026-11-02T17:20:00Z')
      ],
      disregardedRecords: [
        record('2026-11-02T12:02:00Z', {
          disregardedAt: new Date('2026-11-05T10:00:00Z'),
          disregardReason: 'Batida duplicada'
        })
      ]
    }),
    day('2026-11-03', { absence: 440 })
  ],
  totals: {} as TTimeSheetEmployee['totals'],
  bankMovements: [{ date: '2026-11-03', credit: 0, debit: 440 }]
}

const build = (input: Partial<Parameters<typeof buildAej>[0]> = {}): string[] =>
  buildAej({
    sheet: {
      company: {
        name: 'Supermercado Teste',
        documentType: 'cnpj',
        document: '11222333000181',
        cei: null
      },
      period: { initialDate: '2026-11-01', finalDate: '2026-11-03' },
      nightWork: null,
      employees: [EMPLOYEE]
    },
    reps: [{ deviceId: DEVICE_ID, serialNumber: '00000000000000042' }],
    program: {
      name: 'Easy Ponto',
      version: '1.0.0',
      developerName: 'EMPRESA TESTE LTDA',
      developerDocument: '11222333000181',
      developerEmail: 'contato@example.com'
    },
    generatedAt: new Date('2026-11-30T21:00:00Z'),
    ...input
  }).split('\r\n')

describe('buildAej', () => {
  test('Writes every record of the Anexo VI layout, in order', () => {
    expect(build()).toEqual([
      '01|1|11222333000181|||Supermercado Teste|2026-11-01|2026-11-03|2026-11-30T21:00:00-0300|002',
      '02|1|1|00000000000000042',
      '03|1|52998224725|Maria Teste',
      '04|08001200-13001720|500|0800|1200|1300|1720',
      '05|1|2026-11-02T08:01:00-0300|1|E|001|O|08001200-13001720|',
      '05|1|2026-11-02T12:00:00-0300|1|S|001|O||',
      '05|1|2026-11-02T12:02:00-0300|1|D|002|O||Batida duplicada',
      '05|1|2026-11-02T13:00:00-0300||E|002|I||Esqueceu de bater',
      '05|1|2026-11-02T17:20:00-0300|1|S|002|O||',
      '07|1|1|2026-11-01||',
      '07|1|2|2026-11-03||',
      '07|1|3|2026-11-03|440|2',
      '08|Easy Ponto|1.0.0|1|11222333000181|EMPRESA TESTE LTDA|contato@example.com',
      '99|1|1|1|1|5|0|3|1',
      `ASSINATURA_DIGITAL_EM_ARQUIVO_P7S${' '.repeat(67)}`,
      ''
    ])
  })

  test('Leaves the REP out when no punch came from the device', () => {
    const lines = build({ reps: [] })

    expect(lines.some((line) => line.startsWith('02|'))).toBe(false)
    expect(lines.find((line) => line.startsWith('99|'))).toBe(
      '99|1|0|1|1|5|0|3|1'
    )
  })

  test('Names the REP of each punch of the device by its position in record 02', () => {
    const lines = build({
      reps: [
        { deviceId: 'relogio-anterior', serialNumber: '00000000000000007' },
        { deviceId: DEVICE_ID, serialNumber: '00000000000000042' }
      ],
      sheet: {
        company: {
          name: 'Supermercado Teste',
          documentType: 'cnpj',
          document: '11222333000181',
          cei: null
        },
        period: { initialDate: '2026-11-02', finalDate: '2026-11-02' },
        nightWork: null,
        employees: [
          {
            ...EMPLOYEE,
            days: [
              day('2026-11-02', {
                punchRecords: [
                  record('2026-11-02T08:00:00Z', {
                    deviceId: 'relogio-anterior'
                  }),
                  record('2026-11-02T17:20:00Z')
                ]
              })
            ],
            bankMovements: []
          }
        ]
      }
    })

    expect(lines.filter((line) => /^0[25]\|/.test(line))).toEqual([
      '02|1|1|00000000000000007',
      '02|2|1|00000000000000042',
      '05|1|2026-11-02T08:00:00-0300|1|E|001|O|08001200-13001720|',
      '05|1|2026-11-02T17:20:00-0300|2|S|001|O||'
    ])
  })

  test("Gives the first entry of a day off the employee's usual schedule", () => {
    const lines = build({
      sheet: {
        company: {
          name: 'Supermercado Teste',
          documentType: 'cpf',
          document: '52998224725',
          cei: null
        },
        period: { initialDate: '2026-11-01', finalDate: '2026-11-01' },
        nightWork: null,
        employees: [
          {
            ...EMPLOYEE,
            days: [
              day('2026-10-31'),
              day('2026-11-01', {
                kind: 'day-off',
                scheduleKind: 'off',
                punchRecords: [record('2026-11-01T09:00:00Z')]
              })
            ],
            bankMovements: []
          }
        ]
      }
    })

    expect(lines[0].split('|').slice(0, 3)).toEqual(['01', '2', '52998224725'])
    expect(lines).toContain(
      '05|1|2026-11-01T09:00:00-0300|1|E|001|O|08001200-13001720|'
    )
  })

  test('Writes the pre-assigned break between the punches, without the REP or a reason', () => {
    const lines = build({
      sheet: {
        company: {
          name: 'Supermercado Teste',
          documentType: 'cnpj',
          document: '11222333000181',
          cei: null
        },
        period: { initialDate: '2026-11-02', finalDate: '2026-11-02' },
        nightWork: null,
        employees: [
          {
            ...EMPLOYEE,
            days: [
              day('2026-11-02', {
                punchRecords: [
                  record('2026-11-02T08:00:00Z'),
                  record('2026-11-02T17:20:00Z')
                ],
                preAssignedBreaks: [{ start: 720, end: 780 }]
              })
            ],
            bankMovements: []
          }
        ]
      }
    })

    expect(lines.filter((line) => line.startsWith('05|'))).toEqual([
      '05|1|2026-11-02T08:00:00-0300|1|E|001|O|08001200-13001720|',
      '05|1|2026-11-02T12:00:00-0300||S|001|P||',
      '05|1|2026-11-02T13:00:00-0300||E|002|P||',
      '05|1|2026-11-02T17:20:00-0300|1|S|002|O||'
    ])
  })

  test('Writes the schedule of a day worked by exception with its own source', () => {
    const lines = build({
      reps: [],
      sheet: {
        company: {
          name: 'Supermercado Teste',
          documentType: 'cnpj',
          document: '11222333000181',
          cei: null
        },
        period: { initialDate: '2026-11-02', finalDate: '2026-11-02' },
        nightWork: null,
        employees: [
          {
            ...EMPLOYEE,
            days: [day('2026-11-02', { exception: 'schedule' })],
            bankMovements: []
          }
        ]
      }
    })

    expect(lines.filter((line) => /^0[57]\|/.test(line))).toEqual([
      '05|1|2026-11-02T08:00:00-0300||E|001|X|08001200-13001720|',
      '05|1|2026-11-02T12:00:00-0300||S|001|X||',
      '05|1|2026-11-02T13:00:00-0300||E|002|X||',
      '05|1|2026-11-02T17:20:00-0300||S|002|X||'
    ])
  })

  test('Counts the night hours of a schedule by the reduced hour', () => {
    const lines = build({
      sheet: {
        company: {
          name: 'Supermercado Teste',
          documentType: 'cnpj',
          document: '11222333000181',
          cei: null
        },
        period: { initialDate: '2026-11-01', finalDate: '2026-11-01' },
        nightWork: {
          start: 1320,
          end: 300,
          reducedHour: true,
          percentage: 20,
          extension: false
        },
        employees: [
          {
            ...EMPLOYEE,
            days: [
              {
                ...day('2026-11-01'),
                schedule: {
                  ...schedule('2026-11-01', 'work'),
                  pairs: [{ entry: 1320, exit: 1740 }]
                }
              }
            ],
            bankMovements: []
          }
        ]
      }
    })

    // 7 clock hours from 22:00 to 05:00 make 8 night hours of 52min30s
    expect(lines).toContain('04|22000500|480|2200|0500')
  })
})

describe('sanitizeText', () => {
  test('Keeps the accents of ISO 8859-1 and removes what would break a field', () => {
    expect(sanitizeText('João | Conceição\r\nSilva')).toBe(
      'João Conceição Silva'
    )
    expect(sanitizeText('Erdős')).toBe('Erdos')
    expect(sanitizeText('a'.repeat(200))).toHaveLength(150)
  })
})
