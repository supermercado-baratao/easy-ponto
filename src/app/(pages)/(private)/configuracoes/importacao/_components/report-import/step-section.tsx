'use client'

import { type ReactNode, useEffect, useId, useRef } from 'react'

import { SettingsFooter } from '@/app/components/ui/custom/settings'

// A step stays mounted while hidden, so going back to it finds every choice as it was
export const StepSection = ({
  title,
  description,
  active,
  focusOnActive,
  footer,
  children
}: {
  title: string
  description: ReactNode
  active: boolean
  focusOnActive: boolean
  footer?: ReactNode
  children: ReactNode
}) => {
  const titleId = useId()
  const titleReference = useRef<HTMLHeadingElement>(null)

  // The button that changed the step is gone with its own, so the focus goes to the new one
  useEffect(() => {
    if (active && focusOnActive) titleReference.current?.focus()
  }, [active, focusOnActive])

  return (
    <section
      aria-labelledby={titleId}
      hidden={!active}
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-1">
        <h2
          id={titleId}
          ref={titleReference}
          tabIndex={-1}
          className="text-base font-semibold outline-none"
        >
          {title}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
      {footer && <SettingsFooter>{footer}</SettingsFooter>}
    </section>
  )
}
