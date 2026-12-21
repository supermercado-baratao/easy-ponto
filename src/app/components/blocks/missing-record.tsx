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
  newTab = false,
  className
}: {
  message: string
  linkLabel: string
  href: string
  newTab?: boolean
  className?: string
}) => {
  const router = useRouter()
  const hasOpened = useRef(false)

  // Back from the other tab, the refresh brings the new record into the form without losing what was typed
  useEffect(() => {
    if (!newTab) return
    const refresh = (): void => {
      if (document.visibilityState === 'visible' && hasOpened.current) {
        router.refresh()
      }
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [newTab, router])

  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      {message}{' '}
      <Link
        href={href}
        target={newTab ? '_blank' : undefined}
        onClick={() => {
          hasOpened.current = true
        }}
        className="text-foreground underline underline-offset-4"
      >
        {linkLabel}
        {newTab && (
          <>
            <ExternalLink
              aria-hidden="true"
              className="ml-1 inline size-3.5 align-text-top"
            />
            <span className="sr-only"> (abre em outra aba)</span>
          </>
        )}
      </Link>
    </p>
  )
}
