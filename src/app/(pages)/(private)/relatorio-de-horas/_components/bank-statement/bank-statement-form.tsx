'use client'

import { FileText } from 'lucide-react'
import { useId } from 'react'
import { toast } from 'sonner'

import { Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { formatPeriod } from '../utils'

const ALL_USERS = null

const BUTTON_LABEL = 'Extrato do banco'

export const BankStatementForm = ({
  period,
  users
}: {
  period: TPunchRecordPeriod
  users: { id: string; name: string; inactive: boolean }[]
}) => {
  const id = useId()
  const { onSubmit, pendingUrl } = useDownload((result) => {
    if (result === 'saved') toast.success('Extrato do banco gerado!')
  })
  const pending = !!pendingUrl

  return (
    <form
      action="/api/downloads/bank-statement"
      method="post"
      onSubmit={onSubmit}
      aria-label="Extrato do banco de horas"
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="inicio" value={period.initialDate} />
      <input type="hidden" name="fim" value={period.finalDate} />
      <div className="flex flex-wrap items-end gap-4">
        <Select
          id={`${id}-funcionario`}
          name="funcionario"
          label="Funcionário do extrato"
          placeholder="Selecione o funcionário"
          defaultValue={ALL_USERS}
          className="min-w-56"
          options={[
            { value: ALL_USERS, label: 'Todos os funcionários' },
            ...users.map(({ id: userId, name, inactive }) => ({
              value: userId,
              label: inactive ? `${name} (inativo)` : name
            }))
          ]}
        />
        <Button
          type="submit"
          variant="outline"
          aria-describedby={`${id}-periodo`}
          disabled={pending}
          focusableWhenDisabled
        >
          {pending ? (
            <Loader mode="inline" label={BUTTON_LABEL} />
          ) : (
            <>
              <FileText aria-hidden="true" />
              {BUTTON_LABEL}
            </>
          )}
        </Button>
      </div>
      <p id={`${id}-periodo`} className="text-sm text-muted-foreground">
        Extrato de {formatPeriod(period)}, o período filtrado
      </p>
    </form>
  )
}
