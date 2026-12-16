import { Clock, Settings } from 'lucide-react'
import { describe, expect, test } from 'vitest'

import type { TNavGroup } from './nav-items'
import {
  filterNavGroups,
  findActiveGroupId,
  findActiveSubItemPath,
  getInitials,
  getItemPath,
  matchesSearch,
  parseClosedGroups,
  serializeClosedGroups,
  toSearchEntries
} from './utils'

const groups: TNavGroup[] = [
  {
    id: 'application',
    name: 'Aplicação',
    items: [{ title: 'Registros de Ponto', path: '/registros', icon: Clock }]
  },
  {
    id: 'system',
    name: 'Sistema',
    items: [
      {
        title: 'Configurações',
        icon: Settings,
        items: [
          { title: 'Visão geral', path: '/configuracoes' },
          {
            title: 'Relógio de ponto',
            path: '/configuracoes/relogio',
            editOnly: true
          }
        ]
      },
      { title: 'Membros', path: '/membros', icon: Settings, editOnly: true }
    ]
  },
  {
    id: 'admin',
    name: 'Administração',
    items: [
      { title: 'Atividades', path: '/atividades', icon: Clock, editOnly: true }
    ]
  }
]

describe('filterNavGroups', () => {
  test('Keeps every item for an editor', () => {
    expect(filterNavGroups(groups, true)).toEqual(groups)
  })

  test('Drops the edit-only items and sub-items, and the groups left empty, for a viewer', () => {
    const visible = filterNavGroups(groups, false)
    expect(visible.map(({ id }) => id)).toEqual(['application', 'system'])
    const system = visible[1]
    expect(system.items.map(({ title }) => title)).toEqual(['Configurações'])
    expect(system.items[0]).toMatchObject({
      items: [{ title: 'Visão geral' }]
    })
  })

  test('Drops an item whose sub-items are all edit-only, for a viewer', () => {
    const visible = filterNavGroups(
      [
        {
          id: 'system',
          name: 'Sistema',
          items: [
            {
              title: 'Configurações',
              icon: Settings,
              items: [{ title: 'Relógio', path: '/relogio', editOnly: true }]
            },
            { title: 'Registros', path: '/registros', icon: Clock }
          ]
        }
      ],
      false
    )
    expect(visible[0].items.map(({ title }) => title)).toEqual(['Registros'])
  })
})

describe('getItemPath', () => {
  test('Leads an item with sub-items to the first one, and any other item to its own path', () => {
    const [, system] = groups
    expect(getItemPath(system.items[0])).toBe('/configuracoes')
    expect(getItemPath(system.items[1])).toBe('/membros')
  })

  test('Leads to the first sub-item left for a viewer', () => {
    const item = {
      title: 'Configurações',
      icon: Settings,
      items: [
        { title: 'Empresa', path: '/configuracoes/empresa', editOnly: true },
        { title: 'Importação', path: '/configuracoes/importacao' }
      ]
    }
    const [visible] = filterNavGroups(
      [{ id: 'system', name: 'Sistema', items: [item] }],
      false
    )
    expect(getItemPath(visible.items[0])).toBe('/configuracoes/importacao')
  })
})

describe('findActiveGroupId', () => {
  test('Finds the group of an item, of a sub-item and of a nested route', () => {
    expect(findActiveGroupId(groups, '/registros')).toBe('application')
    expect(findActiveGroupId(groups, '/registros/123')).toBe('application')
    expect(findActiveGroupId(groups, '/configuracoes/relogio')).toBe('system')
  })

  test('Ignores a route that only shares the prefix of an item', () => {
    expect(findActiveGroupId(groups, '/registros-de-ponto')).toBeNull()
  })
})

describe('findActiveSubItemPath', () => {
  const subItems = [
    { title: 'Visão geral', path: '/configuracoes' },
    { title: 'Relógio de ponto', path: '/configuracoes/relogio' }
  ]

  test('Takes the longest sub-item that holds the route', () => {
    expect(findActiveSubItemPath(subItems, '/configuracoes')).toBe(
      '/configuracoes'
    )
    expect(findActiveSubItemPath(subItems, '/configuracoes/relogio')).toBe(
      '/configuracoes/relogio'
    )
    expect(findActiveSubItemPath(subItems, '/membros')).toBeNull()
  })
})

describe('closed groups cookie', () => {
  test('Reads back what it writes', () => {
    const ids = ['reports', 'system']
    expect(parseClosedGroups(serializeClosedGroups(ids))).toEqual(ids)
  })

  test('Reads a missing or empty cookie as no closed group', () => {
    expect(parseClosedGroups(undefined)).toEqual([])
    expect(parseClosedGroups(serializeClosedGroups([]))).toEqual([])
  })
})

describe('toSearchEntries', () => {
  test('Lists the sub-items under the title of their item', () => {
    expect(
      toSearchEntries(groups).map(({ group, title }) => `${group}: ${title}`)
    ).toEqual([
      'Aplicação: Registros de Ponto',
      'Sistema: Configurações',
      'Sistema: Configurações › Visão geral',
      'Sistema: Configurações › Relógio de ponto',
      'Sistema: Membros',
      'Administração: Atividades'
    ])
  })
})

describe('matchesSearch', () => {
  test('Ignores accents and case on both sides', () => {
    expect(matchesSearch('Configurações', 'configuracoes')).toBe(true)
    expect(matchesSearch('Ferias', 'FÉRIAS')).toBe(true)
    expect(matchesSearch('Relatório de Horas', ' horas ')).toBe(true)
  })

  test('Refuses a text without the search', () => {
    expect(matchesSearch('Feriados', 'férias')).toBe(false)
  })
})

describe('getInitials', () => {
  test('Takes the first letters of the first and last names', () => {
    expect(getInitials('maria da silva')).toBe('MS')
    expect(getInitials('  João  ')).toBe('J')
    expect(getInitials('')).toBe('')
  })
})
