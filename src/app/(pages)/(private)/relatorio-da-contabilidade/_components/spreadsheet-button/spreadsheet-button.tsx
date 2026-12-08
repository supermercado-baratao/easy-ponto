'use client'

import { Sheet } from 'lucide-react'

import { Loader } from '@/app/components/ui/custom/loader'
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
        {pending ? (
          <Loader mode="inline" label="Baixar planilha" />
        ) : (
          <>
            <Sheet aria-hidden="true" />
            <span className="max-sm:sr-only">Baixar planilha</span>
          </>
        )}
      </Button>
    </form>
  )
}
