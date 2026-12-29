import { describe, expect, test } from 'vitest'

import type { TPendingItem } from '@/models/pending-item/types'

import type { TPendingItemGroup } from './types'
import {
  getPendingItemsHref,
  getResolvePath,
  getTabFromParameter,
  getTypeFromParameter,
  paginateGroups,
  PENDING_ITEMS_PER_PAGE
} from './utils'

const createItems = (count: number): TPendingItem[] =>
  Array.from({ length: count }, (_, index) => ({
    key: `user-without-schedule:${index}`,
    type: 'user-without-schedule',
    user: { id: String(index), name: `Funcionário ${index}` }
  }))

const SETUP: TPendingItem = {
  key: 'company-setup:device',
  type: 'company-setup',
  step: 'device'
}

const paginate = (
  count: number,
  page: number
): NonNullable<TPendingItemGroup['expanded']> =>
  paginateGroups(createItems(count), { type: 'user-without-schedule', page })[0]
    .expanded!

describe('paginateGroups', () => {
  test('Keeps the total of every group and the items of only the expanded one', () => {
    const groups = paginateGroups([SETUP, ...createItems(45)], {
      type: 'user-without-schedule',
      page: 2
    })

    expect(groups[0]).toEqual({
      type: 'company-setup',
      total: 1,
      expanded: null
    })
    expect(groups[1]).toMatchObject({
      type: 'user-without-schedule',
      total: 45,
      expanded: { page: 2, pageCount: 3 }
    })
    expect(groups[1].expanded?.items.map(({ key }) => key)).toEqual(
      createItems(45)
        .slice(20, 40)
        .map(({ key }) => key)
    )
  })

  test('Collapses every group without a chosen type', () => {
    const groups = paginateGroups([SETUP], { type: null, page: 1 })

    expect(groups).toEqual([
      { type: 'company-setup', total: 1, expanded: null }
    ])
  })

  test('Goes back to the last page when the only item of the page left the list', () => {
    expect(paginate(PENDING_ITEMS_PER_PAGE + 1, 2).items).toHaveLength(1)
    expect(paginate(PENDING_ITEMS_PER_PAGE, 2)).toMatchObject({
      page: 1,
      pageCount: 1
    })
  })

  test.each([NaN, 0, -3, 1.5])('Shows the first page for %s', (page) => {
    expect(paginate(45, page).page).toBe(1)
  })
})

describe('getPendingItemsHref', () => {
  test('Writes the tab, the group and the page the parameters read back', () => {
    const { searchParams } = new URL(
      getPendingItemsHref({ tab: 'dismissed', type: 'odd-punches', page: 3 }),
      'http://localhost'
    )

    expect(getTabFromParameter(searchParams.get('aba')!)).toBe('dismissed')
    expect(getTypeFromParameter(searchParams.get('grupo')!)).toBe('odd-punches')
    expect(searchParams.get('pagina')).toBe('3')
  })

  test('Leaves the defaults out', () => {
    expect(getPendingItemsHref({ tab: 'open' })).toBe('/pendencias')
  })
})

describe('getResolvePath', () => {
  const item: TPendingItem = {
    key: 'unscheduled-holiday:ana:2026-12-25',
    type: 'unscheduled-holiday',
    user: { id: 'ana', name: 'Ana' },
    date: '2026-12-25',
    holidayName: 'Natal',
    punches: 2,
    worked: 240,
    adjusted: false
  }

  test('Opens the form of the holiday, or the calendar for a day already adjusted', () => {
    expect(getResolvePath(item, true)).toBe(
      '/feriados?ano=2026&escalar=2026-12-25'
    )
    expect(getResolvePath({ ...item, adjusted: true }, true)).toBe(
      '/calendario?mes=2026-12&funcionario=ana'
    )
  })

  test('Takes the extra minutes to the punches of their month', () => {
    expect(
      getResolvePath(
        {
          key: 'extra-minutes:ana:2026-12',
          type: 'extra-minutes',
          user: { id: 'ana', name: 'Ana' },
          month: '2026-12',
          days: 3,
          minutes: 18
        },
        true
      )
    ).toBe(
      '/registros-de-ponto?funcionario=ana&inicio=2026-12-01&fim=2026-12-31'
    )
  })

  test('Takes the viewer to the punches of the month', () => {
    expect(getResolvePath(item, false)).toBe(
      '/registros-de-ponto?funcionario=ana&inicio=2026-12-01&fim=2026-12-31'
    )
  })
})
