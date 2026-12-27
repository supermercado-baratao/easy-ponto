'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  use,
  useTransition
} from 'react'

import { Loader } from '@/app/components/ui/custom/loader'
import { Tabs } from '@/app/components/ui/shadcn/tabs'

import type { TPendingItemsTab } from './types'

const NavigationContext = createContext<(href: string) => void>(() => {})

// Only the search params change, which never shows `loading.tsx`
export const NavigationProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const navigate = (href: string): void => {
    startTransition(() => {
      router.push(href, { scroll: false })
    })
  }
  return (
    <NavigationContext value={navigate}>
      {children}
      <Loader mode="content" open={pending} />
    </NavigationContext>
  )
}

export const NavigationLink = ({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & {
  href: string
}) => {
  const navigate = use(NavigationContext)
  return (
    <Link
      href={href}
      onNavigate={(event) => {
        event.preventDefault()
        navigate(href)
      }}
      {...props}
    />
  )
}

export const NavigationTabs = ({
  tab,
  hrefs,
  children
}: {
  tab: TPendingItemsTab
  // Built on the server, so the labels and the detectors stay out of the client bundle
  hrefs: Record<TPendingItemsTab, string>
  children: ReactNode
}) => {
  const navigate = use(NavigationContext)
  return (
    <Tabs
      value={tab}
      onValueChange={(value: TPendingItemsTab) => {
        navigate(hrefs[value])
      }}
    >
      {children}
    </Tabs>
  )
}
