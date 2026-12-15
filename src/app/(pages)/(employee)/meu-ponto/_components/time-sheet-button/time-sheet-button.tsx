'use client'

import { Download } from 'lucide-react'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'

export const TimeSheetButton = ({
  month,
  label = 'Baixar espelho do mês',
  accessibleLabel,
  size
}: {
  month: string
  label?: string
  size?: 'sm'
  // A list of months names the month in each button
  accessibleLabel?: string
}) => {
  const { onSubmit, pendingUrl } = useDownload()
  const pending = !!pendingUrl

  return (
    <form
      action="/api/downloads/month-time-sheet"
      method="post"
      onSubmit={onSubmit}
    >
      <input type="hidden" name="mes" value={month} />
      <Button
        type="submit"
        variant="outline"
        size={size}
        disabled={pending}
        focusableWhenDisabled
        aria-label={accessibleLabel}
      >
        <PendingContent pending={pending}>
          <Download aria-hidden="true" />
          {label}
        </PendingContent>
      </Button>
    </form>
  )
}
