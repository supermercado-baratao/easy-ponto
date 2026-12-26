'use client'

import { cn } from 'cn'
import { ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

export const MissingRecord = ({
  message,
  linkLabel,
  href,
  className
}: {
  message: string
  linkLabel: string
  href: string
  className?: string
}) => {
  const router = useRouter()
  const hasOpened = useRef(false)
  const markAsOpened = (): void => {
    hasOpened.current = true
  }

  // Back from the other tab, the refresh brings the new record into the form without losing what was typed
  useEffect(() => {
    const refresh = (): void => {
      if (document.visibilityState === 'visible' && hasOpened.current) {
        router.refresh()
      }
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [router])

  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      {message}{' '}
      <Link
        href={href}
        target="_blank"
        onClick={markAsOpened}
        // The middle button and the browser's menu open the link without a click event, and the menu never
        // tells what was chosen in it, so opening it counts too (#324)
        onAuxClick={markAsOpened}
        onContextMenu={markAsOpened}
        className="text-foreground underline underline-offset-4"
      >
        {linkLabel}
        <ExternalLink
          aria-hidden="true"
          className="ml-1 inline size-3.5 align-text-top"
        />
        <span className="sr-only"> (abre em outra aba)</span>
      </Link>
    </p>
  )
}
