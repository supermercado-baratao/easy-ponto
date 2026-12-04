'use client'

import { Download, Trash2 } from 'lucide-react'
import { useActionState, useId, useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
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
import { saveDownload } from '@/app/utils/download'
import { dayjs } from '@/infra/dayjs'
import { RECORD_RETENTION_YEARS } from '@/models/record-retention/utils'

import { discardRecords, exportRecords } from './actions'
import type { TDiscardRecordsState, TExportRecordsState } from './types'

export const DiscardRecordsButton = ({
  id,
  name,
  retentionEndDate
}: {
  id: string
  name: string
  retentionEndDate: string
}) => {
  const fieldId = useId()
  const [open, setOpen] = useState(false)
  // The data can't come back, so the editor keeps a copy before discarding it (#170)
  const [exported, setExported] = useState(false)
  const [confirmation, setConfirmation] = useState('')

  const [, exportAction, exportPending] = useActionState(
    async (
      previousState: TExportRecordsState,
      formData: FormData
    ): Promise<TExportRecordsState> => {
      const result = await exportRecords(previousState, formData)
      if (!result.success) {
        showActionError(result)
        return result
      }
      if (result.data) {
        saveDownload(result.data)
        toast.success('Espelho de Ponto gerado!')
      } else {
        toast.info('O funcionário não tem registros de ponto para exportar.')
      }
      setExported(true)
      return result
    },
    {}
  )

  const [, discardAction, discardPending] = useActionState(
    async (
      previousState: TDiscardRecordsState,
      formData: FormData
    ): Promise<TDiscardRecordsState> => {
      const result = await discardRecords(previousState, formData)
      if (result.success) {
        toast.success('Dados descartados com sucesso!')
        setOpen(false)
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )

  const confirmed = exported && confirmation.trim() === name.trim()
  const pending = exportPending || discardPending

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setConfirmation('')
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Descartar os dados de ${name}`}
          />
        }
      >
        <Trash2 aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Descartar os dados de {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            O prazo de guarda dos registros de ponto ({RECORD_RETENTION_YEARS}{' '}
            anos depois do fim do contrato) terminou em{' '}
            {dayjs(retentionEndDate).format('DD/MM/YYYY')}. O descarte apaga do
            Easy Ponto o funcionário, as batidas, as justificativas, as escalas,
            as férias, o banco de horas e o acesso dele, e não pode ser
            desfeito. O relógio de ponto continua com o AFD original, e os
            backups antigos continuam com os dados até serem apagados.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form action={exportAction}>
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            focusableWhenDisabled
            className="w-full"
          >
            {exportPending ? (
              <Loader mode="inline" label="Baixar o Espelho de Ponto" />
            ) : (
              <>
                <Download aria-hidden="true" />
                Baixar o Espelho de Ponto
              </>
            )}
          </Button>
        </form>
        <form id={`${fieldId}-form`} action={discardAction}>
          <input type="hidden" name="id" value={id} />
          <FormField
            id={`${fieldId}-confirmation`}
            name="confirmation"
            label="Digite o nome do funcionário para confirmar"
            description={
              exported
                ? undefined
                : 'Baixe o Espelho de Ponto antes de descartar os dados.'
            }
            autoComplete="off"
            disabled={!exported}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button
            type="submit"
            form={`${fieldId}-form`}
            variant="destructive"
            disabled={!confirmed || pending}
            focusableWhenDisabled
          >
            {discardPending ? (
              <Loader mode="inline" label="Descartar" />
            ) : (
              'Descartar'
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
