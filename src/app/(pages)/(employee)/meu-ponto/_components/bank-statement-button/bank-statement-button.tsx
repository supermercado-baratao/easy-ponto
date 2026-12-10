'use client'

import { Download } from 'lucide-react'
import { useId } from 'react'

import { Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'

const BUTTON_LABEL = 'Baixar extrato do banco'

export const BankStatementButton = ({
  closings
}: {
  closings: { id: string; label: string }[]
}) => {
  const id = useId()
  const { onSubmit, pendingUrl } = useDownload()
  const pending = !!pendingUrl

  return (
    <form
      action="/api/downloads/my-bank-statement"
      method="post"
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-4"
    >
      <Select
        id={`${id}-fechamento`}
        name="fechamento"
        label="Período fechado do banco"
        placeholder="Selecione o período"
        defaultValue={closings[0].id}
        className="min-w-56"
        options={closings.map(({ id: closingId, label }) => ({
          value: closingId,
          label
        }))}
      />
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        focusableWhenDisabled
      >
        {pending ? (
          <Loader mode="inline" label={BUTTON_LABEL} />
        ) : (
          <>
            <Download aria-hidden="true" />
            {BUTTON_LABEL}
          </>
        )}
      </Button>
    </form>
  )
}
