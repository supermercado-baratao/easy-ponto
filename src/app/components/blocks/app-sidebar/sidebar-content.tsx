import { cn } from 'cn'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense, useState } from 'react'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/app/components/ui/shadcn/collapsible'
import {
  SidebarContent as _SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem
} from '@/app/components/ui/shadcn/sidebar'
import { useCanEdit } from '@/app/hooks/use-can-edit'

import { CountBadge, CountLabel } from './count'
import { navGroups, type TNavItem, type TNavSubItem } from './nav-items'
import type { TSidebarCounts } from './types'
import {
  CLOSED_GROUPS_COOKIE_NAME,
  filterNavGroups,
  findActiveGroupId,
  findActiveSubItemPath,
  getItemPath,
  isPathActive,
  serializeClosedGroups
} from './utils'

// The same lifetime as the cookie of the collapsed sidebar (SIDEBAR_COOKIE_MAX_AGE)
const CLOSED_GROUPS_COOKIE_MAX_AGE = 60 * 60 * 24 * 7

const saveClosedGroups = (groupIds: string[]): void => {
  // eslint-disable-next-line unicorn/no-document-cookie -- the layout reads it on the server, like the sidebar's own cookie
  document.cookie = `${CLOSED_GROUPS_COOKIE_NAME}=${serializeClosedGroups(groupIds)}; path=/; max-age=${CLOSED_GROUPS_COOKIE_MAX_AGE}`
}

// A page inside an item's route (e.g. an employee's page) is still that item's location
const getAriaCurrent = (
  path: string,
  pathname: string
): 'page' | 'location' | undefined => {
  if (pathname === path) return 'page'
  return isPathActive(path, pathname) ? 'location' : undefined
}

const chevronClassName =
  'transition-transform duration-200 group-data-panel-open/collapsible-trigger:rotate-90'

const NavItemWithSubItems = ({
  item,
  pathname
}: {
  item: Extract<TNavItem, { items: TNavSubItem[] }>
  pathname: string
}) => {
  const href = getItemPath(item)
  const activePath = findActiveSubItemPath(item.items, pathname)
  const active = activePath !== null
  const [open, setOpen] = useState(active)
  const [previousActive, setPreviousActive] = useState(active)

  // Opens when the route enters the item's pages and closes when it leaves them
  if (active !== previousActive) {
    setPreviousActive(active)
    setOpen(active)
  }

  // With the submenu closed, the item shows where the user is in place of its sub-items
  const showsLocation = active && !open

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      render={<SidebarMenuItem />}
    >
      {/* The item always navigates to its first sub-item, so opening and closing the submenu takes a button of its own (#278) */}
      <SidebarMenuButton
        isActive={showsLocation}
        aria-current={
          showsLocation ? getAriaCurrent(href, pathname) : undefined
        }
        render={<Link href={href} />}
      >
        <item.icon />
        <span>{item.title}</span>
      </SidebarMenuButton>
      <CollapsibleTrigger
        aria-label={`Páginas de ${item.title}`}
        render={<SidebarMenuAction className="group/collapsible-trigger" />}
      >
        <ChevronRight aria-hidden="true" className={chevronClassName} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub>
          {item.items.map((subItem) => {
            return (
              <SidebarMenuSubItem key={subItem.path}>
                <SidebarMenuSubButton
                  isActive={subItem.path === activePath}
                  aria-current={
                    subItem.path === activePath
                      ? getAriaCurrent(subItem.path, pathname)
                      : undefined
                  }
                  render={<Link href={subItem.path} />}
                >
                  <span>{subItem.title}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            )
          })}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  )
}

const NavItem = ({
  item,
  pathname,
  counts
}: {
  item: TNavItem
  pathname: string
  counts: TSidebarCounts
}) => {
  if ('items' in item) {
    return <NavItemWithSubItems item={item} pathname={pathname} />
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isPathActive(item.path, pathname)}
        aria-current={getAriaCurrent(item.path, pathname)}
        render={<Link href={item.path} />}
      >
        <item.icon />
        <span>
          {item.title}
          {item.count && (
            <Suspense>
              <CountLabel kind={item.count} count={counts[item.count]} />
            </Suspense>
          )}
        </span>
      </SidebarMenuButton>
      {item.count && (
        <Suspense>
          <CountBadge count={counts[item.count]} />
        </Suspense>
      )}
    </SidebarMenuItem>
  )
}

export const SidebarContent = ({
  closedGroups,
  counts
}: {
  closedGroups: string[]
  counts: TSidebarCounts
}) => {
  const canEdit = useCanEdit()
  const pathname = usePathname()
  const groups = filterNavGroups(navGroups, canEdit)
  const activeGroupId = findActiveGroupId(groups, pathname)
  const [closed, setClosed] = useState(() =>
    closedGroups.filter((id) => id !== activeGroupId)
  )
  const [previousActiveGroupId, setPreviousActiveGroupId] =
    useState(activeGroupId)

  // Opens the group of a page reached from outside the menu (a link, the search)
  if (activeGroupId !== previousActiveGroupId) {
    setPreviousActiveGroupId(activeGroupId)
    setClosed(closed.filter((id) => id !== activeGroupId))
  }

  const handleOpenChange = (groupId: string, open: boolean) => {
    const next = open
      ? closed.filter((id) => id !== groupId)
      : [...closed, groupId]
    setClosed(next)
    saveClosedGroups(next)
  }

  return (
    <_SidebarContent>
      {groups.map(({ id, name, items }) => (
        <Collapsible
          key={id}
          open={!closed.includes(id)}
          onOpenChange={(open) => handleOpenChange(id, open)}
          render={<SidebarGroup />}
        >
          <SidebarGroupLabel
            render={
              <CollapsibleTrigger className="group/collapsible-trigger w-full hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
            }
          >
            {name}
            <ChevronRight
              aria-hidden="true"
              className={cn('ml-auto', chevronClassName)}
            />
          </SidebarGroupLabel>
          <CollapsibleContent>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => (
                  <NavItem
                    key={item.title}
                    item={item}
                    pathname={pathname}
                    counts={counts}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </_SidebarContent>
  )
}
