import { cn } from 'cn'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

// A native `details`, since its closed content stays mounted: the fields inside are still submitted, and
// a page of the server needs no client component to open it (#361)
export const Disclosure = ({
  title,
  summary,
  open = false,
  id,
  className,
  children
}: {
  title: ReactNode
  // What the closed section holds, so nobody opens it only to check
  summary?: ReactNode
  // The reader opens and closes it after the first render. Only a change of this value does it again, such as an
  // error in one of the fields inside
  open?: boolean
  id?: string
  className?: string
  children: ReactNode
}) => (
  <details
    id={id}
    open={open}
    className={cn('group/disclosure rounded-lg border', className)}
  >
    <summary className="flex cursor-pointer list-none items-start gap-2 rounded-lg px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-3 [&::-webkit-details-marker]:hidden">
      <ChevronRight
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open/disclosure:rotate-90"
      />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{title}</span>
        {summary && <span className="text-muted-foreground">{summary}</span>}
      </span>
    </summary>
    <div className="flex flex-col gap-4 px-3 pt-1 pb-3">{children}</div>
  </details>
)
