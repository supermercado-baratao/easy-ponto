import { describe, expect, test } from 'vitest'

import type { PunchReason, PunchRecord, User } from '@/infra/database/types'
import type { TPunchTreatment } from '@/models/punch-reason/utils'
import type { TReportMotive } from '@/models/synchronization/types'
import type {
  TReportDisregardedRecord,
  TReportPunchRecord,
  TReportUser
} from '@/models/time-card-report/types'

import {
  collectMotives,
  getMotiveKey,
  getUsersToUpdate,
  matchUsers,
  planPunchRecords,
  resolveMotives
} from './report'

const maria = {
  id: '1',
  name: 'Maria Teste',
  pis: '000000000001',
  cpf: '52998224725',
  registration: '42'
} as User

const joao = {
  id: '2',
  name: 'João Teste',
  pis: '000000000002',
  cpf: null,
  registration: '43'
} as User

const createReason = (
  reason: Partial<PunchReason> & Pick<PunchReason, 'id' | 'name'>
): PunchReason =>
  ({ inclusion: true, disregard: false, ...reason }) as PunchReason

const motive = (treatment: TPunchTreatment, text: string): TReportMotive => ({
  treatment,
  key: getMotiveKey(text),
  motive: text
})

const punch = (
  datetime: Date,
  reason: string
): Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'> & {
  reason: string
} => ({
  companyId: 'c1',
  pis: '000000000001',
  datetime,
  reason
})

const saved = (record: Partial<PunchRecord>): PunchRecord =>
  ({
    companyId: 'c1',
    pis: '000000000001',
    disregardedAt: null,
    reason: null,
    ...record
  }) as PunchRecord

describe('matchUsers', () => {
  test('Matches by the CPF first and then by the name', () => {
    const matches = matchUsers(
      [maria, joao],
      [
        { name: 'MARIA TESTE', cpf: '52998224725' },
        { name: 'João Teste', cpf: '39053344705' },
        { name: 'Ana Teste', cpf: null }
      ]
    )

    expect(matches).toEqual(
      new Map([
        ['MARIA TESTE', maria],
        ['João Teste', joao]
      ])
    )
  })

  test('Does not match by the name when the CPFs differ', () => {
    const matches = matchUsers(
      [maria],
      [{ name: 'Maria Teste', cpf: '39053344705' }]
    )

    expect(matches.size).toBe(0)
  })
})

describe('getUsersToUpdate', () => {
  test('Keeps the saved value of a field the report leaves empty or does not print', () => {
    const reportUsers: TReportUser[] = [
      {
        name: 'Maria Teste',
        cpf: '52998224725',
        position: 'Caixa',
        admissionDate: null
      },
      { name: 'João Teste', cpf: '39053344705', department: 'Açougue' },
      { name: 'Ana Teste', position: 'Gerente' }
    ]

    expect(
      getUsersToUpdate(matchUsers([maria, joao], reportUsers), reportUsers)
    ).toEqual([
      { id: '1', position: 'Caixa' },
      { id: '2', department: 'Açougue', cpf: '39053344705' }
    ])
  })

  test('Keeps the admission of a readmitted employee when the report has one of a previous contract', () => {
    const reportUsers: TReportUser[] = [
      {
        name: 'Maria Teste',
        cpf: '52998224725',
        admissionDate: new Date('2024-01-10T00:00:00.000Z')
      },
      {
        name: 'João Teste',
        admissionDate: new Date('2025-03-01T00:00:00.000Z')
      }
    ]

    expect(
      getUsersToUpdate(
        matchUsers([maria, joao], reportUsers),
        reportUsers,
        new Map([
          ['1', '2025-02-28'],
          ['2', '2025-02-28']
        ])
      )
    ).toEqual([
      { id: '1' },
      { id: '2', admissionDate: new Date('2025-03-01T00:00:00.000Z') }
    ])
  })
})

describe('collectMotives', () => {
  test('Collects the motives of the matched employees once per spelling', () => {
    const datetime = new Date('2025-10-01T13:00:00.000Z')
    const punchRecords: TReportPunchRecord[] = [
      {
        userName: 'Maria Teste',
        datetime,
        afdDatetime: null,
        reason: 'Esquecimento'
      },
      {
        userName: 'Maria Teste',
        datetime,
        afdDatetime: null,
        reason: ' ESQUECIMENTO '
      },
      { userName: 'Maria Teste', datetime, afdDatetime: null, reason: null },
      {
        userName: 'Maria Teste',
        datetime,
        afdDatetime: datetime,
        reason: null
      },
      { userName: 'Ana Teste', datetime, afdDatetime: null, reason: 'Outro' }
    ]
    const disregardedRecords: TReportDisregardedRecord[] = [
      { userName: 'Maria Teste', datetime, reason: 'Esquecimento' }
    ]

    expect(
      collectMotives({
        punchRecords,
        disregardedRecords,
        matches: new Map([['Maria Teste', maria]]),
        format: 'secullum'
      })
    ).toEqual([
      {
        treatment: 'inclusion',
        key: 'esquecimento',
        motive: 'Esquecimento'
      },
      {
        treatment: 'inclusion',
        key: 'importada do relatório do secullum',
        motive: 'Importada do relatório do Secullum'
      },
      {
        treatment: 'disregard',
        key: 'esquecimento',
        motive: 'Esquecimento'
      }
    ])
  })
})

describe('resolveMotives', () => {
  const forgot = createReason({ id: 'r1', name: 'Esquecimento' })
  const duplicated = createReason({
    id: 'r2',
    name: 'Batida duplicada',
    inclusion: false,
    disregard: true
  })
  const broken = createReason({
    id: 'r3',
    name: 'Relógio com defeito',
    disregard: true
  })

  test('Resolves by the choice, then by the saved mapping, then by the name of a reason that allows the treatment', () => {
    const result = resolveMotives({
      motives: [
        motive('inclusion', 'Bateu errado'),
        motive('inclusion', 'Relógio parado'),
        motive('inclusion', 'ESQUECIMENTO'),
        motive('disregard', 'Esquecimento'),
        motive('inclusion', 'Batida duplicada')
      ],
      reasons: [forgot, duplicated, broken],
      mappings: [
        { treatment: 'inclusion', motive: 'relógio parado', reasonId: 'r3' }
      ],
      resolutions: { inclusion: { 'bateu errado': 'r1' } }
    })

    expect(result.reasonsByMotive).toEqual(
      new Map([
        ['inclusion|bateu errado', forgot],
        ['inclusion|relógio parado', broken],
        ['inclusion|esquecimento', forgot]
      ])
    )
    expect(result.unknownMotives).toEqual([
      motive('disregard', 'Esquecimento'),
      motive('inclusion', 'Batida duplicada')
    ])
    expect(result.chosen).toEqual([
      { treatment: 'inclusion', motive: 'bateu errado', reasonId: 'r1' }
    ])
  })
})

describe('planPunchRecords', () => {
  const datetime = new Date('2025-10-01T13:00:00.000Z')
  const other = new Date('2025-10-01T14:00:00.000Z')

  test('Creates the new punches and gives the reason to the ones saved with the generic text', () => {
    const plan = planPunchRecords({
      included: [
        punch(datetime, 'Esquecimento'),
        punch(datetime, 'Esquecimento'),
        punch(other, 'Esquecimento')
      ],
      disregarded: [],
      savedRecords: [
        saved({
          id: 'p1',
          datetime: other,
          origin: 'included',
          reason: 'Importada do relatório do Secullum'
        })
      ],
      legacyReason: 'Importada do relatório do Secullum'
    })

    expect(plan.create).toEqual([punch(datetime, 'Esquecimento')])
    expect(plan.updateReasons).toEqual([{ id: 'p1', reason: 'Esquecimento' }])
  })

  test('Disregards the device punch of the minute and counts the ones not found', () => {
    const plan = planPunchRecords({
      included: [],
      disregarded: [
        punch(datetime, 'Batida duplicada'),
        punch(other, 'Batida duplicada'),
        punch(new Date('2025-10-01T15:00:00.000Z'), 'Batida duplicada')
      ],
      savedRecords: [
        saved({ id: 'p1', datetime, origin: 'device' }),
        saved({
          id: 'p2',
          datetime: other,
          origin: 'device',
          disregardedAt: new Date()
        })
      ],
      legacyReason: 'Importada do relatório do Secullum'
    })

    expect(plan.disregard).toEqual([{ id: 'p1', reason: 'Batida duplicada' }])
    expect(plan.unchanged).toEqual([punch(other, 'Batida duplicada')])
    expect(plan.skippedDisregards).toEqual([
      punch(new Date('2025-10-01T15:00:00.000Z'), 'Batida duplicada')
    ])
  })
})
