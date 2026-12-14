'use client'

import { Separator } from '@/app/components/ui/shadcn/separator'
import { Sidebar } from '@/app/components/ui/shadcn/sidebar'

import { SidebarContent } from './sidebar-content'
import { SidebarFooter } from './sidebar-footer'
import { SidebarHeader } from './sidebar-header'
import type { TSidebarAccount, TSidebarCompany, TSidebarCounts } from './types'

export const AppSidebar = ({
  company,
  companies,
  account,
  version,
  closedGroups,
  counts,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  company: TSidebarCompany
  companies: TSidebarCompany[]
  account: TSidebarAccount
  version: string
  closedGroups: string[]
  counts: TSidebarCounts
}) => {
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader company={company} companies={companies} />
      <Separator />
      <SidebarContent closedGroups={closedGroups} counts={counts} />
      <Separator />
      <SidebarFooter account={account} version={version} />
    </Sidebar>
  )
}
