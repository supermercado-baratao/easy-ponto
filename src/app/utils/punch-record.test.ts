import { describe, expect, test } from 'vitest'

import type { TPunchRecordHistoryEvent } from '@/models/punch-record/types'

import {
  getPunchRecordEventAuthor,
  getPunchRecordEventDescription
} from './punch-record'

const DATE = '2026-03-02'

const createEvent = (
  fields: Partial<TPunchRecordHistoryEvent>
): TPunchRecordHistoryEvent => ({
  id: 'event',
  punchRecordId: 'record',
  action: 'include',
  source: 'manual',
  datetime: new Date('2026-03-02T08:00:00Z'),
  previousDatetime: null,
  reason: 'Esquecimento',
  previousReason: null,
  actorName: 'Ana Souza',
  createdAt: new Date('2026-03-02T15:30:00Z'),
  ...fields
})

describe('getPunchRecordEventDescription', () => {
  test('Describes each treatment with its reason', () => {
    expect(getPunchRecordEventDescription(createEvent({}), DATE)).toBe(
      'Incluiu a batida das 08:00. Motivo: Esquecimento'
    )
    expect(
      getPunchRecordEventDescription(
        createEvent({
          source: 'import',
          reason: 'Falta de energia',
          previousReason: 'Esquecimento'
        }),
        DATE
      )
    ).toBe(
      'Incluiu a batida das 08:00. Motivo: Falta de energia (antes: Esquecimento)'
    )
    const removal = createEvent({
      action: 'remove',
      datetime: null,
      previousDatetime: new Date('2026-03-02T08:00:00Z'),
      reason: null,
      previousReason: 'Esquecimento'
    })
    expect(getPunchRecordEventDescription(removal, DATE)).toBe(
      'Removeu a batida das 08:00. Motivo da inclusão: Esquecimento'
    )
    expect(
      getPunchRecordEventDescription(
        createEvent({ action: 'disregard', reason: 'Batida duplicada' }),
        DATE
      )
    ).toBe('Desconsiderou a batida das 08:00. Motivo: Batida duplicada')
    expect(
      getPunchRecordEventDescription(
        createEvent({
          action: 'restore',
          reason: null,
          previousReason: 'Batida duplicada'
        }),
        DATE
      )
    ).toBe(
      'Restaurou a batida das 08:00. Motivo da desconsideração: Batida duplicada'
    )
  })

  test('Shows the time and the reason an edit changed, and only those', () => {
    const edit = createEvent({
      action: 'update',
      previousDatetime: new Date('2026-03-02T07:50:00Z'),
      previousReason: 'Esquecimento'
    })

    expect(getPunchRecordEventDescription(edit, DATE)).toBe(
      'Editou a batida das 07:50 para 08:00'
    )
    expect(
      getPunchRecordEventDescription(
        {
          ...edit,
          previousDatetime: edit.datetime,
          reason: 'Horário corrigido'
        },
        DATE
      )
    ).toBe(
      'Editou a batida das 08:00. Motivo: Horário corrigido (antes: Esquecimento)'
    )
  })

  test('Shows the date of a punch outside the day', () => {
    const nextDay = createEvent({ datetime: new Date('2026-03-03T01:00:00Z') })
    expect(getPunchRecordEventDescription(nextDay, DATE)).toBe(
      'Incluiu a batida das 01:00 (03/03). Motivo: Esquecimento'
    )
  })
})

describe('getPunchRecordEventAuthor', () => {
  test('Names the member, the time in the store, the import and the request', () => {
    expect(getPunchRecordEventAuthor(createEvent({}))).toBe(
      'Ana Souza, 02/03/2026 às 12:30'
    )
    expect(getPunchRecordEventAuthor(createEvent({ source: 'import' }))).toBe(
      'Ana Souza, 02/03/2026 às 12:30, na importação do relatório'
    )
    expect(getPunchRecordEventAuthor(createEvent({ source: 'request' }))).toBe(
      'Ana Souza, 02/03/2026 às 12:30, ao aprovar a solicitação do funcionário'
    )
  })
})
