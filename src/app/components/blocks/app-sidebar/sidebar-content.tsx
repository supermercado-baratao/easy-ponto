import Link from 'next/link'
import { Suspense } from 'react'

import {
  SidebarContent as _SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/app/components/ui/shadcn/sidebar'
import { useCanEdit } from '@/app/hooks/use-can-edit'

import { CountBadge, CountLabel } from './count'
import { navItems } from './nav-items'
import type { TSidebarCounts } from './types'

export const SidebarContent = ({ counts }: { counts: TSidebarCounts }) => {
  const canEdit = useCanEdit()
  return (
    <_SidebarContent>
      {navItems.map(({ section, groups }) =>
        groups.map(({ name, items }, index) => (
          <SidebarGroup key={`${section}-${index}`}>
            <SidebarGroupLabel>{name}</SidebarGroupLabel>
            <SidebarMenu>
              {items
                .filter(({ editOnly }) => canEdit || !editOnly)
                .map((item, index) => (
                  <SidebarMenuItem key={index}>
                    <SidebarMenuButton render={<Link href={item.path} />}>
                      <item.icon />
                      <span>
                        {item.title}
                        {item.count && (
                          <Suspense>
                            <CountLabel
                              kind={item.count}
                              count={counts[item.count]}
                            />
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
                ))}
            </SidebarMenu>
          </SidebarGroup>
        ))
      )}
    </_SidebarContent>
  )
}
