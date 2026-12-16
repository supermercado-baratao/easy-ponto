import type { TNavGroup, TNavItem, TNavSubItem } from './nav-items'

export const CLOSED_GROUPS_COOKIE_NAME = 'sidebar_closed_groups'

export type TSearchEntry = {
  group: string
  title: string
  path: string
  icon: TNavItem['icon']
}

export const filterNavGroups = (
  groups: TNavGroup[],
  canEdit: boolean
): TNavGroup[] => {
  const isVisible = ({ editOnly }: { editOnly?: boolean }): boolean =>
    canEdit || !editOnly
  return groups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => isVisible(item))
        .map((item) =>
          'items' in item
            ? {
                ...item,
                items: item.items.filter((subItem) => isVisible(subItem))
              }
            : item
        )
        .filter((item) => !('items' in item) || item.items.length > 0)
    }))
    .filter(({ items }) => items.length > 0)
}

export const getItemPath = (item: TNavItem): string => {
  if (!('items' in item)) return item.path
  const [first] = item.items
  if (!first) throw new Error(`The sidebar item ${item.title} has no sub-item`)
  return first.path
}

export const isPathActive = (path: string, pathname: string): boolean =>
  pathname === path || pathname.startsWith(`${path}/`)

// The sub-items share the item's route (/configuracoes and /configuracoes/relogio), so only the longest match is active
export const findActiveSubItemPath = (
  subItems: TNavSubItem[],
  pathname: string
): string | null =>
  subItems
    .map(({ path }) => path)
    .filter((path) => isPathActive(path, pathname))
    .toSorted((a, b) => b.length - a.length)[0] ?? null

const isItemActive = (item: TNavItem, pathname: string): boolean =>
  'items' in item
    ? item.items.some(({ path }) => isPathActive(path, pathname))
    : isPathActive(item.path, pathname)

export const findActiveGroupId = (
  groups: TNavGroup[],
  pathname: string
): string | null =>
  groups.find(({ items }) => items.some((item) => isItemActive(item, pathname)))
    ?.id ?? null

export const parseClosedGroups = (value: string | undefined): string[] =>
  value ? decodeURIComponent(value).split(',').filter(Boolean) : []

export const serializeClosedGroups = (groupIds: string[]): string =>
  encodeURIComponent(groupIds.join(','))

export const toSearchEntries = (groups: TNavGroup[]): TSearchEntry[] =>
  groups.flatMap(({ name, items }) =>
    items.flatMap((item) => [
      {
        group: name,
        title: item.title,
        path: getItemPath(item),
        icon: item.icon
      },
      ...('items' in item ? item.items : []).map((subItem) => ({
        group: name,
        title: `${item.title} › ${subItem.title}`,
        path: subItem.path,
        icon: item.icon
      }))
    ])
  )

export const normalizeSearchText = (text: string): string =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

export const matchesSearch = (text: string, search: string): boolean =>
  normalizeSearchText(text).includes(normalizeSearchText(search))

export const getInitials = (name: string): string => {
  const [first = '', ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1) ?? ''
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
}
