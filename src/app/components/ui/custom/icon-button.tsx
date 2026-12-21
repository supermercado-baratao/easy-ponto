'use client'

import Link from 'next/link'
import type { ComponentProps, ReactElement } from 'react'

import { Button } from '@/app/components/ui/shadcn/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/app/components/ui/shadcn/tooltip'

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

export const IconLink = ({
  tooltip,
  ...props
}: ComponentProps<typeof Link> & { tooltip: string }): ReactElement => (
  <WithTooltip tooltip={tooltip} render={<Link {...props} />} />
)
