import { ChevronsUpDown, KeyRound, LogOut, Palette } from 'lucide-react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import { useTransition } from 'react'

import { signOut } from '@/app/components/blocks/sign-out/actions'
import { Loader } from '@/app/components/ui/custom/loader'
import { GitHub } from '@/app/components/ui/icons/github'
import { Avatar, AvatarFallback } from '@/app/components/ui/shadcn/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import {
  SidebarFooter as _SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar
} from '@/app/components/ui/shadcn/sidebar'
import { REPOSITORY_URL } from '@/app/utils/guides'

import { Search } from './search'
import type { TSidebarAccount } from './types'
import { getInitials } from './utils'

const THEMES = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' }
]

const AccountSummary = ({ account }: { account: TSidebarAccount }) => (
  <>
    <Avatar aria-hidden="true" className="size-8 rounded-lg after:rounded-lg">
      <AvatarFallback className="rounded-lg">
        {getInitials(account.name)}
      </AvatarFallback>
    </Avatar>
    <span className="grid flex-1 text-left text-sm leading-tight">
      <span className="truncate font-medium">{account.name}</span>
      <span className="truncate text-xs text-muted-foreground">
        {account.email}
      </span>
    </span>
  </>
)

const AccountMenu = ({
  account,
  version
}: {
  account: TSidebarAccount
  version: string
}) => {
  const { isMobile } = useSidebar()
  const { theme, setTheme } = useTheme()
  const [signingOut, startSignOut] = useTransition()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            aria-busy={signingOut}
            className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
          />
        }
      >
        <AccountSummary account={account} />
        <span className="sr-only"> (menu da conta)</span>
        <ChevronsUpDown aria-hidden="true" className="ml-auto" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? 'bottom' : 'right'}
        align="end"
        sideOffset={4}
        className="min-w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2 px-1 py-1.5 font-normal text-foreground">
            <AccountSummary account={account} />
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLinkItem
            closeOnClick
            render={<Link href="/trocar-senha" />}
          >
            <KeyRound />
            Trocar senha
          </DropdownMenuLinkItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Palette />
              Tema
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                {THEMES.map(({ value, label }) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {/* Kept open, so the item shows the sign-out running */}
          <DropdownMenuItem
            closeOnClick={false}
            disabled={signingOut}
            onClick={() => startSignOut(() => signOut())}
          >
            {signingOut ? <Loader mode="inline" /> : <LogOut />}
            Sair
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem
          closeOnClick
          className="text-xs text-muted-foreground"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <GitHub />
          Easy Ponto {version}, código no GitHub
          <span className="sr-only"> (abre em nova aba)</span>
        </DropdownMenuLinkItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export const SidebarFooter = ({
  account,
  version
}: {
  account: TSidebarAccount
  version: string
}) => (
  <_SidebarFooter>
    <SidebarMenu>
      <SidebarMenuItem>
        <Search />
      </SidebarMenuItem>
      <SidebarMenuItem>
        <AccountMenu account={account} version={version} />
      </SidebarMenuItem>
    </SidebarMenu>
  </_SidebarFooter>
)
