'use client'

import { use } from 'react'

import { SidebarMenuBadge } from '@/app/components/ui/shadcn/sidebar'

import type { TSidebarCounts } from './types'

type TCountProps = { count: Promise<number | null> }

const LABELS: Record<keyof TSidebarCounts, [string, string]> = {
  pendingItems: ['aberta', 'abertas'],
  employeeRequests: ['pendente', 'pendentes']
}

export const CountBadge = ({ count }: TCountProps) => {
  const value = use(count)
  return value ? (
    <SidebarMenuBadge aria-hidden="true">{value}</SidebarMenuBadge>
  ) : null
}

// The badge sits beside the link, so the link carries the count for screen readers
export const CountLabel = ({
  kind,
  count
}: TCountProps & { kind: keyof TSidebarCounts }) => {
  const value = use(count)
  const [singular, plural] = LABELS[kind]
  return value ? (
    <span className="sr-only">
      {' '}
      ({value === 1 ? `1 ${singular}` : `${value} ${plural}`})
    </span>
  ) : null
}
