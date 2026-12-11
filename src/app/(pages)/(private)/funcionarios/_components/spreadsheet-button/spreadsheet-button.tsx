'use client'

import { Sheet } from 'lucide-react'
import { type FormEvent, useId, useRef, useState } from 'react'

import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { Loader } from '@/app/components/ui/custom/loader'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDownload } from '@/app/hooks/use-download'

// The spreadsheet holds personal data (LGPD), so the download asks first; before hydration the
// form still posts natively and downloads without the dialog (#222)
export const SpreadsheetButton = ({
  filters
}: {
  filters: TUsersFilterValues
}) => {
  const formId = useId()
  // Safari doesn't focus a clicked button, so the dialog can't rely on the previously focused element
  const buttonReference = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const { onSubmit: download, pendingUrl } = useDownload(() => setOpen(false))
  const pending = !!pendingUrl
  const fields = {
    nome: filters.name,
    cargo: filters.position,
    situacao: filters.status,
    contrato: filters.contractType,
    grupo: filters.group,
    funcao: filters.jobFunction
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    const { submitter } = event.nativeEvent as SubmitEvent
    if (submitter?.hasAttribute('data-confirm')) {
      download(event)
      return
    }
    event.preventDefault()
    setOpen(true)
  }

  return (
    <>
      <form
        id={formId}
        action="/api/downloads/employee-list"
        method="post"
        onSubmit={onSubmit}
        className="print:hidden"
      >
        {Object.entries(fields).map(([name, value]) =>
          value ? (
            <input key={name} type="hidden" name={name} value={value} />
          ) : null
        )}
        <Button ref={buttonReference} type="submit" variant="outline" size="sm">
          <Sheet aria-hidden="true" />
          <span className="max-sm:sr-only">Baixar planilha</span>
        </Button>
      </form>
      <AlertDialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!pending) setOpen(nextOpen)
        }}
      >
        <AlertDialogContent finalFocus={buttonReference}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Baixar a planilha de funcionários?
            </AlertDialogTitle>
            <AlertDialogDescription>
              A planilha tem dados pessoais, como o CPF e o PIS, protegidos pela
              LGPD. Guarde o arquivo com cuidado e não o compartilhe fora da
              empresa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <Button
              type="submit"
              form={formId}
              data-confirm
              disabled={pending}
              focusableWhenDisabled
            >
              {pending ? (
                <Loader mode="inline" label="Baixar planilha" />
              ) : (
                'Baixar planilha'
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
