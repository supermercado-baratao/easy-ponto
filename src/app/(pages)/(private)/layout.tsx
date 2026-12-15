import { cookies } from 'next/headers'

import { AppSidebar } from '@/app/components/blocks/app-sidebar/app-sidebar'
import {
  CLOSED_GROUPS_COOKIE_NAME,
  parseClosedGroups
} from '@/app/components/blocks/app-sidebar/utils'
import { PermissionsProvider } from '@/app/components/providers/permissions-provider'
import {
  SidebarInset,
  SidebarProvider
} from '@/app/components/ui/shadcn/sidebar'
import { PROGRAM_VERSION } from '@/constants/program'
import { requireCompany } from '@/entry/session'

import { countEmployeeRequests, countPendingItems } from './data'

const Layout = async ({
  children
}: Readonly<{
  children: React.ReactNode
}>) => {
  const { user, role, company, companies, canEdit, isPlatformAdmin } =
    await requireCompany()
  const cookieStore = await cookies()
  const closedGroups = parseClosedGroups(
    cookieStore.get(CLOSED_GROUPS_COOKIE_NAME)?.value
  )
  // Not awaited, so the page doesn't wait for the counts
  const counts = {
    pendingItems: countPendingItems({ companyId: company.id, canEdit }),
    employeeRequests: countEmployeeRequests({ companyId: company.id, canEdit })
  }
  return (
    <PermissionsProvider canEdit={canEdit}>
      <SidebarProvider
        style={
          {
            '--sidebar-width': 'calc(var(--spacing) * 72)',
            '--header-height': 'calc(var(--spacing) * 12)'
          } as React.CSSProperties
        }
      >
        <AppSidebar
          variant="inset"
          company={{ id: company.id, name: company.name, role }}
          companies={companies}
          isPlatformAdmin={isPlatformAdmin}
          account={{ name: user.name, email: user.email }}
          version={PROGRAM_VERSION}
          closedGroups={closedGroups}
          counts={counts}
        />
        <SidebarInset>{children}</SidebarInset>
      </SidebarProvider>
    </PermissionsProvider>
  )
}

export default Layout
