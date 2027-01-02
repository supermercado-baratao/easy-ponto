import { describe, expect, test } from 'vitest'

import type { Synchronization } from '@/infra/database/types'
import type { TDeviceSummary } from '@/models/device/types'

import {
  getAgentState,
  getNextAutomaticRun,
  getSectionSummaries,
  type TAgentState,
  type TDeviceState
} from './utils'

const now = new Date('2026-12-14T12:00:00Z')
const since = new Date('2026-12-01T12:00:00Z')

const run = (status: string): Synchronization =>
  ({ status, createdAt: new Date('2026-12-14T11:00:00Z') }) as Synchronization

describe('getAgentState', () => {
  test('Asks for a token before anything else', () => {
    expect(
      getAgentState({
        hasToken: false,
        status: { last: run('failed'), lastSucceededAt: null },
        since,
        now
      })
    ).toBe('no-token')
  })

  test('Reports the failure of the last run before the overdue warning', () => {
    expect(
      getAgentState({
        hasToken: true,
        status: { last: run('failed'), lastSucceededAt: null },
        since,
        now
      })
    ).toBe('failed')
  })

  test('Is overdue without a success for more than 6 hours', () => {
    expect(
      getAgentState({
        hasToken: true,
        status: {
          last: run('succeeded'),
          lastSucceededAt: new Date('2026-12-14T05:00:00Z')
        },
        since,
        now
      })
    ).toBe('overdue')
    expect(
      getAgentState({
        hasToken: true,
        status: {
          last: run('succeeded'),
          lastSucceededAt: new Date('2026-12-14T07:00:00Z')
        },
        since,
        now
      })
    ).toBe('ok')
  })

  test('Waits for the first run, even after 6 hours', () => {
    const status = { last: null, lastSucceededAt: null }

    expect(
      getAgentState({
        hasToken: true,
        status,
        since: new Date('2026-12-14T11:00:00Z'),
        now
      })
    ).toBe('waiting')
    expect(getAgentState({ hasToken: true, status, since, now })).toBe(
      'waiting'
    )
  })

  test('Shows a run in progress', () => {
    expect(
      getAgentState({
        hasToken: true,
        status: { last: run('running'), lastSucceededAt: null },
        since,
        now
      })
    ).toBe('running')
  })
})

describe('getNextAutomaticRun', () => {
  test('Counts the interval from the last automatic run, skipping the manual ones', () => {
    expect(
      getNextAutomaticRun([
        { origin: 'manual', createdAt: new Date('2026-12-14T11:30:00Z') },
        { origin: 'automatic', createdAt: new Date('2026-12-14T10:00:00Z') }
      ])
    ).toEqual(new Date('2026-12-14T12:00:00Z'))
  })

  test('Has no next run before the first automatic one', () => {
    expect(
      getNextAutomaticRun([
        { origin: 'file', createdAt: new Date('2026-12-14T11:30:00Z') }
      ])
    ).toBeNull()
  })
})

const findItems = (
  summaries: ReturnType<typeof getSectionSummaries>,
  title: string
): unknown => summaries.find((summary) => summary.title === title)?.items

const createDeviceState = (name: string, state: TAgentState): TDeviceState => ({
  state,
  status: {
    device: { name } as TDeviceSummary,
    last: null,
    lastSucceededAt: null
  }
})

describe('getSectionSummaries', () => {
  const base = {
    company: { cpfCnpj: '12345678000190' },
    certificate: null,
    devices: [createDeviceState('Entrada', 'ok')],
    journeyRules: { punchTolerance: 5, dailyTolerance: 10, minBreak: 60 },
    overtimeBands: [],
    regimeVersions: [
      { startDate: '1988-10-05', weeklyLimit: 2640 },
      { startDate: '2026-12-16', weeklyLimit: 2520 }
    ],
    today: '2026-12-14',
    now
  }

  test('Warns of what is missing from each section', () => {
    const summaries = getSectionSummaries({
      ...base,
      company: { cpfCnpj: null },
      devices: []
    })

    expect(findItems(summaries, 'Empresa')).toEqual([
      { text: 'Dados da empresa não preenchidos', warning: true },
      { text: 'Certificado digital não enviado (opcional, assina o AEJ)' }
    ])
    expect(findItems(summaries, 'Relógio de ponto')).toEqual([
      { text: 'Relógio não cadastrado', warning: true }
    ])
    expect(findItems(summaries, 'Adicionais de hora extra')).toEqual([
      { text: 'Falta o adicional de algum tipo de dia', warning: true }
    ])
  })

  test('Shows only the waiting warning before the first run', () => {
    const summaries = getSectionSummaries({
      ...base,
      devices: [createDeviceState('Entrada', 'waiting')]
    })

    expect(findItems(summaries, 'Relógio de ponto')).toEqual([
      { text: 'Aguardando a primeira sincronização', warning: true }
    ])
  })

  test('Shows the state of each device of a company with several', () => {
    const summaries = getSectionSummaries({
      ...base,
      devices: [
        createDeviceState('Entrada', 'ok'),
        createDeviceState('Depósito', 'failed')
      ]
    })

    expect(findItems(summaries, 'Relógio de ponto')).toEqual([
      { text: 'Entrada: funcionando', warning: false },
      { text: 'Depósito: falhou', warning: true }
    ])
  })

  test('Warns of an expired certificate', () => {
    const summaries = getSectionSummaries({
      ...base,
      certificate: {
        holderName: 'Empresa',
        holderDocument: '12345678000190',
        validFrom: new Date('2025-01-01T00:00:00Z'),
        validUntil: new Date('2026-01-01T12:00:00Z'),
        email: 'contato@example.com',
        updatedAt: now
      }
    })

    expect(findItems(summaries, 'Empresa')).toEqual([
      { text: 'CNPJ 12.345.678/0001-90' },
      { text: 'Certificado vencido em 01/01/2026', warning: true }
    ])
  })

  test('Shows only the next regime version when there is one', () => {
    expect(findItems(getSectionSummaries(base), 'Regime de jornada')).toEqual([
      { text: 'Limite semanal passa a 42:00 em 16/12/2026' }
    ])
  })

  test('Shows the weekly limit in effect without a next version', () => {
    expect(
      findItems(
        getSectionSummaries({ ...base, today: '2026-12-16' }),
        'Regime de jornada'
      )
    ).toEqual([{ text: 'Limite de 42:00 por semana' }])
  })
})
