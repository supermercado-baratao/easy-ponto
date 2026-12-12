'use client'

import { Sheet } from 'lucide-react'

import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const PeriodSpreadsheetButton = ({
  action,
  period,
  filters
}: {
  action: string
  period: TPunchRecordPeriod
  filters: TUsersFilterValues
}) => {
  const { onSubmit, pendingUrl } = useDownload()
  const pending = !!pendingUrl
  const fields = {
    inicio: period.initialDate,
    fim: period.finalDate,
    nome: filters.name,
    cargo: filters.position,
    situacao: filters.status,
    contrato: filters.contractType,
    grupo: filters.group,
    funcao: filters.jobFunction
  }

  return (
    <form
      action={action}
      method="post"
      onSubmit={onSubmit}
      className="print:hidden"
    >
      {Object.entries(fields).map(([name, value]) =>
        value ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null
      )}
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
