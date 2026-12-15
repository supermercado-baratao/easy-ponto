import { cn } from 'cn'
import { ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'

import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { GUIDE_URLS, type TGuide } from '@/app/utils/guides'

export const GuideLink = ({
  guide,
  variant = 'inline',
  iconOnlyOnPhones = false,
  className,
  children
}: {
  guide: TGuide
  variant?: 'button' | 'inline'
  // In a page header, a phone has no room for the label next to the title
  iconOnlyOnPhones?: boolean
  className?: string
  children: ReactNode
}) => (
  <a
    href={GUIDE_URLS[guide]}
    target="_blank"
    rel="noopener noreferrer"
    className={cn(
      variant === 'button'
        ? cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'print:hidden')
        : 'text-foreground underline underline-offset-4',
      className
    )}
  >
    {iconOnlyOnPhones ? (
      <span className="max-sm:sr-only">{children}</span>
    ) : (
      children
    )}
    {variant === 'inline' ? (
      // The word joiner keeps the icon on the line of the last word
      <span className="whitespace-nowrap">
        &#8288;
        <ExternalLink
          aria-hidden="true"
          className="ml-0.5 inline size-3.5 align-[-0.125em]"
        />
      </span>
    ) : (
      <ExternalLink aria-hidden="true" />
    )}
    <span className="sr-only"> (abre em nova aba)</span>
  </a>
)
