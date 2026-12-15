'use client'

import { Sheet } from 'lucide-react'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const SpreadsheetButton = ({
  period
}: {
  period: TPunchRecordPeriod
}) => {
  const { onSubmit, pendingUrl } = useDownload()
  const pending = !!pendingUrl

  return (
    <form
      action="/api/downloads/accounting-spreadsheet"
      method="post"
      onSubmit={onSubmit}
      className="print:hidden"
    >
      <input type="hidden" name="inicio" value={period.initialDate} />
      <input type="hidden" name="fim" value={period.finalDate} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        focusableWhenDisabled
      >
        <PendingContent pending={pending}>
          <Sheet aria-hidden="true" />
          <span className="max-sm:sr-only">Baixar planilha</span>
        </PendingContent>
      </Button>
    </form>
  )
}
