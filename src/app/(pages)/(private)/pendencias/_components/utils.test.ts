import { describe, expect, test } from 'vitest'

import type { TPendingItem } from '@/models/pending-item/types'

import type { TPendingItemGroup } from './types'
import {
  getPendingItemsHref,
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
