import { cn } from 'cn'
import { type LucideProps } from 'lucide-react'

import { Spinner } from '../shadcn-io/spinner'

type TLoaderProps = {
  mode: 'screen' | 'content' | 'inline'
  variant?: 'ellipsis' | 'circle'
  open?: boolean
  label?: string
} & LucideProps

export const Loader = (props: TLoaderProps) => {
  const {
    mode,
    variant = 'circle',
    className,
    open = true,
    label,
    ...rest
  } = props

  if (!open) return null

  const spinner = (
    <Spinner
      className={cn(mode === 'inline' ? className : cn('size-8', className))}
      variant={variant}
      aria-hidden
      {...rest}
    />
  )

  if (mode === 'inline') {
    return (
      <>
        {spinner}
        {label && <span className="sr-only">{label}</span>}
      </>
    )
  }

  // Text, not aria-label: screen readers announce the content of a live region, not its name
  const statusText = <span className="sr-only">{label ?? 'Carregando'}</span>

  if (mode === 'content') {
    return (
      // Only the content loads, so the menu stays usable (#266); sticky, or a long page would put the
      // spinner off the screen
      <div
        role="status"
        className="absolute inset-0 z-10 rounded-[inherit] bg-background/60"
      >
        <div className="sticky top-0 flex h-svh max-h-full items-center justify-center">
          {spinner}
          {statusText}
        </div>
      </div>
    )
  }

  return (
    <div
      role="status"
      className="absolute inset-0 flex h-svh w-full items-center justify-center"
    >
      {spinner}
      {statusText}
    </div>
  )
}
