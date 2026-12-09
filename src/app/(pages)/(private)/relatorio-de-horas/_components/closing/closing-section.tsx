'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useId, useState } from 'react'
import { toast } from 'sonner'

import { Loader } from '@/app/components/ui/custom/loader'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type { THoursBankReport } from '@/models/hours-bank/types'

import { StartBankDialog } from '../start-bank/start-bank-dialog'
import { formatBankStart, formatPeriod, getHoursReportHref } from '../utils'
import { closePeriod, reopenPeriod } from './actions'
import type { TClosingState } from './types'

const ClosingDialog = ({
  trigger,
  title,
  description,
  warning,
  confirmLabel,
  successMessage,
  fields,
  action,
  onSuccess,
  disabled,
  describedBy
}: {
  trigger: string
  title: string
  description: string
  warning?: string | null
  confirmLabel: string
  successMessage: string
  fields: Record<string, string>
  action: (state: TClosingState, formData: FormData) => Promise<TClosingState>
  onSuccess?: () => void
  disabled?: boolean
  describedBy?: string
}) => {
  const initialState: TClosingState = {}
  const [open, setOpen] = useState(false)
  const [, formAction, pending] = useActionState(
    async (
      previousState: TClosingState,
      formData: FormData
    ): Promise<TClosingState> => {
      const result = await action(previousState, formData)
      if (result.success) {
        toast.success(successMessage)
        setOpen(false)
        onSuccess?.()
      } else {
        showActionError(result)
        if (result.message) setOpen(false)
      }
      return result
    },
    initialState
  )

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        disabled={disabled}
        render={
          <Button
            variant="outline"
            focusableWhenDisabled
            aria-describedby={describedBy}
          />
        }
      >
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription
            render={<div />}
            className="flex flex-col gap-2"
          >
            <p>{description}</p>
            {warning && <p>{warning}</p>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <Button
              type="submit"
              disabled={pending}
              focusableWhenDisabled
              className="w-full"
            >
              {pending ? (
                <Loader mode="inline" label={confirmLabel} />
              ) : (
                confirmLabel
              )}
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const DiscardStartDialog = ({ closingId }: { closingId: string }) => (
  <ClosingDialog
    trigger="Descartar o início"
    title="Descartar o início do banco de horas?"
    description="Os dias antes do início voltam a contar no banco de horas, e ele poderá ser iniciado em outra data."
    confirmLabel="Descartar"
    successMessage="Início do banco de horas descartado com sucesso!"
    fields={{ id: closingId }}
    action={reopenPeriod}
  />
)

export const ClosingSection = ({
  report,
  canEdit
}: {
  report: Pick<
    THoursBankReport,
    | 'period'
    | 'order'
    | 'closing'
    | 'lastClosing'
    | 'closeIssue'
    | 'closeWarning'
  >
  canEdit: boolean
}) => {
  const router = useRouter()
  const issueId = useId()
  const { period, order, closing, lastClosing, closeIssue, closeWarning } =
    report

  if (closing) {
    return (
      <section
        aria-label="Fechamento"
        className="flex flex-wrap items-center gap-4"
      >
        <p className="text-sm text-muted-foreground">
          {closing.initial
            ? `Banco de horas iniciado em ${formatBankStart(closing.endDate)}, com o saldo de todos os funcionários zerado.`
            : 'Período fechado. Os valores abaixo são os salvos no fechamento.'}
        </p>
        {canEdit &&
          closing.id === lastClosing?.id &&
          (closing.initial ? (
            <DiscardStartDialog closingId={closing.id} />
          ) : (
            <ClosingDialog
              trigger="Reabrir período"
              title="Reabrir período?"
              description={`Os saldos salvos de ${formatPeriod(period)} serão descartados e o período volta a ser calculado pelas batidas.`}
              confirmLabel="Reabrir"
              successMessage="Período reaberto com sucesso!"
              fields={{ id: closing.id }}
              action={reopenPeriod}
            />
          ))}
      </section>
    )
  }

  if (!canEdit && !lastClosing) return null

  return (
    <section
      aria-label="Fechamento"
      className="flex flex-wrap items-center gap-4"
    >
      {canEdit && (
        <ClosingDialog
          trigger="Fechar período"
          title="Fechar período?"
          description={`Os saldos de ${formatPeriod(period)} serão salvos e passam a ser o saldo anterior do próximo período.`}
          warning={closeWarning}
          confirmLabel="Fechar"
          successMessage="Período fechado com sucesso!"
          fields={period}
          action={closePeriod}
          onSuccess={() =>
            router.replace(getHoursReportHref({ ...period, order }))
          }
          disabled={closeIssue !== null}
          describedBy={closeIssue ? issueId : undefined}
        />
      )}
      {canEdit && !lastClosing && (
        <StartBankDialog defaultDate={period.initialDate} order={order} />
      )}
      {canEdit && lastClosing?.initial && (
        <DiscardStartDialog closingId={lastClosing.id} />
      )}
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        {canEdit && closeIssue && <p id={issueId}>{closeIssue}</p>}
        {canEdit && closeWarning && <p>{closeWarning}</p>}
        {lastClosing && (
          <p>
            {lastClosing.initial
              ? `Banco de horas iniciado em ${formatBankStart(lastClosing.endDate)}.`
              : `Último período fechado: ${formatPeriod({ initialDate: lastClosing.startDate, finalDate: lastClosing.endDate })}.`}
          </p>
        )}
      </div>
    </section>
  )
}
