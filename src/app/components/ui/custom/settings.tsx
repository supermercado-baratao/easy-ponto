import { cn } from 'cn'
import { type ComponentProps, type ReactNode, useId } from 'react'

import { MainContent } from '@/app/components/ui/custom/main-content'

export const SettingsPage = ({
  title,
  description,
  children
}: {
  title: string
  description?: ReactNode
  children: ReactNode
}) => (
  <MainContent className="flex w-full max-w-4xl flex-col gap-12 lg:px-6 lg:py-8">
    <div className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && (
        <p className="max-w-prose text-sm text-muted-foreground">
          {description}
        </p>
      )}
    </div>
    {children}
  </MainContent>
)

export const SettingsSection = ({
  title,
  description,
  action,
  footer,
  children,
  className
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  footer?: ReactNode
  children: ReactNode
  className?: string
}) => {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex flex-col', className)}
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          {description && (
            <p className="max-w-prose text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
      {footer && <SettingsFooter>{footer}</SettingsFooter>}
    </section>
  )
}

export const SettingsFooter = ({
  className,
  ...props
}: ComponentProps<'div'>) => (
  <div
    className={cn(
      'flex flex-wrap justify-end gap-2 border-t pt-4 empty:hidden',
      className
    )}
    {...props}
  />
)

export const SettingsRow = ({
  label,
  description,
  descriptionId,
  error,
  errorId,
  children,
  className
}: {
  label: ReactNode
  description?: ReactNode
  descriptionId?: string
  error?: string
  errorId?: string
  children: ReactNode
  className?: string
}) => (
  <div
    className={cn(
      'grid gap-3 border-t py-5 md:grid-cols-2 md:gap-10',
      className
    )}
  >
    <div className="flex flex-col gap-1.5">
      {typeof label === 'string' ? (
        <p className="text-sm leading-none font-medium">{label}</p>
      ) : (
        label
      )}
      {description && (
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
    </div>
    <div className="flex min-w-0 flex-col gap-2">
      {children}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  </div>
)
