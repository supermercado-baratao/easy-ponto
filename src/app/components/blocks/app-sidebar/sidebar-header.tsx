'use client'

import { Building2, ChevronsUpDown, Clock, Plus } from 'lucide-react'
import Link from 'next/link'
import { useTransition } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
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
import { CREATE_COMPANY_PATH, PLATFORM_PATH } from '@/app/utils/platform'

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
  companies,
  isPlatformAdmin
}: {
  company: TSidebarCompany
  companies: TSidebarCompany[]
  isPlatformAdmin: boolean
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
        <span className="sr-only">
          {companies.length > 1
            ? ' (trocar de empresa)'
            : ' (menu de empresas)'}
        </span>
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
        {isPlatformAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Plataforma</DropdownMenuLabel>
              <DropdownMenuLinkItem render={<Link href={PLATFORM_PATH} />}>
                <Building2 aria-hidden="true" />
                Empresas da plataforma
              </DropdownMenuLinkItem>
              <DropdownMenuLinkItem
                render={<Link href={CREATE_COMPANY_PATH} />}
              >
                <Plus aria-hidden="true" />
                Cadastrar empresa
              </DropdownMenuLinkItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const SidebarHeader = ({
  company,
  companies,
  isPlatformAdmin
}: {
  company: TSidebarCompany
  companies: TSidebarCompany[]
  isPlatformAdmin: boolean
}) => (
  <_SidebarHeader>
    <SidebarMenu>
      <SidebarMenuItem>
        {/* A single company has nothing to switch to, so it is only a menu for the platform admin */}
        {isPlatformAdmin || companies.length > 1 ? (
          <CompanySwitcher
            company={company}
            companies={companies}
            isPlatformAdmin={isPlatformAdmin}
          />
        ) : (
          <div className="flex h-12 items-center gap-2 p-2 text-sm">
            <CompanySummary company={company} />
          </div>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  </_SidebarHeader>
)
