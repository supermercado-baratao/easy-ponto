'use client'

import { ChevronsUpDown, Clock } from 'lucide-react'
import { useTransition } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import {
  SidebarHeader as _SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/app/components/ui/shadcn/sidebar'
import { showActionError } from '@/app/utils/action-error'
import { getRoleLabel } from '@/app/utils/member-role'

import { switchCompany } from './actions'
import type { TSidebarCompany } from './types'

const CompanySummary = ({ company }: { company: TSidebarCompany }) => (
  <>
    <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
      <Clock aria-hidden="true" className="size-4" />
    </span>
    <span className="grid flex-1 text-left leading-tight">
      <span className="truncate font-medium">{company.name}</span>
      <span className="truncate text-xs text-sidebar-foreground/70">
        {getRoleLabel(company.role)}
      </span>
    </span>
  </>
)

const CompanySwitcher = ({
  company,
  companies
}: {
  company: TSidebarCompany
  companies: TSidebarCompany[]
}) => {
  const [pending, startTransition] = useTransition()

  const handleChange = (companyId: string) => {
    if (pending || companyId === company.id) return
    startTransition(async () => {
      if (await switchCompany(companyId)) return
      showActionError({ fatalError: true })
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            aria-busy={pending}
            className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
          />
        }
      >
        <CompanySummary company={company} />
        <span className="sr-only"> (trocar de empresa)</span>
        <ChevronsUpDown aria-hidden="true" className="ml-auto" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-56">
        <DropdownMenuRadioGroup value={company.id} onValueChange={handleChange}>
          <DropdownMenuLabel>Empresas</DropdownMenuLabel>
          {companies.map(({ id, name, role }) => (
            <DropdownMenuRadioItem key={id} value={id}>
              <span className="grid leading-tight">
                <span className="truncate">{name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {getRoleLabel(role)}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const SidebarHeader = ({
  company,
  companies
}: {
  company: TSidebarCompany
  companies: TSidebarCompany[]
}) => (
  <_SidebarHeader>
    <SidebarMenu>
      <SidebarMenuItem>
        {/* A single company has nothing to switch to, so it isn't a menu (#255 adds "Cadastrar empresa") */}
        {companies.length > 1 ? (
          <CompanySwitcher company={company} companies={companies} />
        ) : (
          <div className="flex h-12 items-center gap-2 p-2 text-sm">
            <CompanySummary company={company} />
          </div>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  </_SidebarHeader>
)
