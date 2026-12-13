'use client'

import { FileDown } from 'lucide-react'

import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/app/components/ui/shadcn/select'
import { useDownload } from '@/app/hooks/use-download'
import {
  DEFAULT_PAYROLL_EXPORT_FORMAT,
  PAYROLL_EXPORT_FORMAT_LABELS,
  PAYROLL_EXPORT_FORMATS
} from '@/models/payroll-export/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

const FORMAT_OPTIONS = PAYROLL_EXPORT_FORMATS.map((format) => ({
  value: format,
  label: PAYROLL_EXPORT_FORMAT_LABELS[format]
}))

// The export is refused while a value has no payroll number or code, so the button points to the alert that says why
export const PayrollExportForm = ({
  period,
  issuesId
}: {
  period: TPunchRecordPeriod
  issuesId: string | null
}) => {
  const { onSubmit, pendingUrl } = useDownload()
  const pending = !!pendingUrl

  return (
    <form
      action="/api/downloads/payroll-export"
      method="post"
      onSubmit={onSubmit}
      className="flex flex-wrap gap-2"
    >
      <input type="hidden" name="inicio" value={period.initialDate} />
      <input type="hidden" name="fim" value={period.finalDate} />
      <Select
        name="formato"
        defaultValue={DEFAULT_PAYROLL_EXPORT_FORMAT}
        items={FORMAT_OPTIONS}
        disabled={pending}
      >
        <SelectTrigger aria-label="Sistema de folha">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FORMAT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="submit"
        disabled={pending || !!issuesId}
        focusableWhenDisabled
        aria-describedby={issuesId ?? undefined}
      >
        {pending ? (
          <Loader mode="inline" label="Exportar para a folha" />
        ) : (
          <>
            <FileDown aria-hidden="true" />
            Exportar para a folha
          </>
        )}
      </Button>
    </form>
  )
}
