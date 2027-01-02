import { Search as SearchIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/app/components/ui/shadcn/command'
import { Kbd, KbdGroup } from '@/app/components/ui/shadcn/kbd'
import { SidebarMenuButton } from '@/app/components/ui/shadcn/sidebar'
import { useCanEdit } from '@/app/hooks/use-can-edit'

import { navGroups } from './nav-items'
import { filterNavGroups, matchesSearch, toSearchEntries } from './utils'

export const Search = () => {
  const canEdit = useCanEdit()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const entries = toSearchEntries(filterNavGroups(navGroups, canEdit))
  const groups = [...new Set(entries.map(({ group }) => group))]

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // The browser's autofill dispatches a keydown without a `key`
      if (event.repeat || event.key?.toLowerCase() !== 'k') return
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      setOpen((open) => !open)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleSelect = (path: string) => {
    setOpen(false)
    router.push(path)
  }

  return (
    <>
      <SidebarMenuButton
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setOpen(true)}
      >
        <SearchIcon />
        <span>Buscar</span>
        <KbdGroup className="ml-auto" aria-hidden="true">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </SidebarMenuButton>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Buscar"
        description="Busque uma página pelo nome."
      >
        {/* cmdk's own filter tells accents apart, so "configuracoes" wouldn't find "Configurações" */}
        <Command
          label="Buscar uma página"
          filter={(value, search) => (matchesSearch(value, search) ? 1 : 0)}
        >
          <CommandInput placeholder="Buscar uma página..." />
          <CommandList>
            <CommandEmpty>Nenhuma página encontrada.</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group} heading={group}>
                {entries
                  .filter((entry) => entry.group === group)
                  .map(({ title, path, icon: Icon }) => (
                    <CommandItem
                      key={path + title}
                      value={title}
                      onSelect={() => handleSelect(path)}
                    >
                      <Icon />
                      <span>{title}</span>
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
