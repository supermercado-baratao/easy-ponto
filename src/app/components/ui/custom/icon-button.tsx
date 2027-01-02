'use client'

import Link, { useLinkStatus } from 'next/link'
import type { ComponentProps, ReactElement, ReactNode } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/app/components/ui/shadcn/tooltip'
import { Spinner } from '@/app/components/ui/shadcn-io/spinner'

// `title` never shows on keyboard focus, so a control with only an icon shows its action in a tooltip; the `aria-label` keeps the full name for screen readers (#301)
const WithTooltip = ({
  tooltip,
  render
}: {
  tooltip: string
  render: ReactElement
}): ReactElement => (
  <Tooltip>
    <TooltipTrigger render={render} />
    <TooltipContent>{tooltip}</TooltipContent>
  </Tooltip>
)

export const IconButton = ({
  tooltip,
  size = 'icon',
  ...props
}: ComponentProps<typeof Button> & { tooltip: string }): ReactElement => (
  <WithTooltip tooltip={tooltip} render={<Button size={size} {...props} />} />
)

// A link that only changes the search params shows no `loading.tsx`, so the icon turns into the spinner (#361)
const LinkIcon = ({ children }: { children: ReactNode }) => {
  const { pending } = useLinkStatus()
  return pending ? <Spinner variant="circle" aria-hidden /> : children
}

export const IconLink = ({
  tooltip,
  children,
  ...props
}: ComponentProps<typeof Link> & { tooltip: string }): ReactElement => (
  <WithTooltip
    tooltip={tooltip}
    render={
      <Link {...props}>
        <LinkIcon>{children}</LinkIcon>
      </Link>
    }
  />
)
