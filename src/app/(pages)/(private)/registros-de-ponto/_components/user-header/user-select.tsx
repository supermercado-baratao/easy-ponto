'use client'

import { ChevronDown } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { matchesSearch } from '@/app/components/blocks/app-sidebar/utils'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/app/components/ui/shadcn/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/app/components/ui/shadcn/popover'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const UserSelect = ({
  options,
  userId,
  period
}: {
  options: { value: string; label: string }[]
  userId: string
  period: TPunchRecordPeriod
}) => {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const handleSelect = (value: string): void => {
    setOpen(false)
    if (value === userId) return
    startTransition(() => {
      router.push(getPunchRecordsHref({ userId: value, ...period }))
    })
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              role="combobox"
              aria-label="Funcionário"
              className="min-w-0 flex-1 justify-between sm:w-80 sm:flex-none"
            />
          }
        >
          <span className="truncate">
            {options.find(({ value }) => value === userId)?.label}
          </span>
          <ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-80 max-w-[calc(100vw-2rem)] p-0"
        >
          <Command
            label="Buscar funcionário"
            defaultValue={userId}
            filter={(_, search, [label = ''] = []) =>
              matchesSearch(label, search) ? 1 : 0
            }
          >
            <CommandInput placeholder="Buscar pelo nome" />
            <CommandList>
              <CommandEmpty>Nenhum funcionário encontrado.</CommandEmpty>
              <CommandGroup>
                {options.map(({ value, label }) => (
                  <CommandItem
                    key={value}
                    value={value}
                    keywords={[label]}
                    data-checked={value === userId}
                    onSelect={() => handleSelect(value)}
                  >
                    {label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Loader mode="content" open={pending} />
    </>
  )
}
