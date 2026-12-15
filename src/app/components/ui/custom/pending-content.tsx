import { cn } from 'cn'

import { Spinner } from '../shadcn-io/spinner'

export const PendingContent = ({
  pending,
  children
}: {
  pending: boolean
  children: React.ReactNode
}) => (
  <span className="grid place-items-center gap-[inherit]">
    {/* opacity, not visibility: a hidden text would take the button's accessible name with it */}
    <span
      className={cn(
        'col-start-1 row-start-1 inline-flex items-center gap-[inherit]',
        pending && 'opacity-0'
      )}
    >
      {children}
    </span>
    {pending && (
      <Spinner
        variant="circle"
        className="col-start-1 row-start-1"
        aria-hidden
      />
    )}
  </span>
)
