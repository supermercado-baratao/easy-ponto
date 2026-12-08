'use client'

import { Download } from 'lucide-react'

import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'

export const TimeSheetButton = ({ month }: { month: string }) => {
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
        disabled={pending}
        focusableWhenDisabled
      >
        {pending ? (
          <Loader mode="inline" label="Baixar espelho do mês" />
        ) : (
          <>
            <Download aria-hidden="true" />
            Baixar espelho do mês
          </>
        )}
      </Button>
    </form>
  )
}
