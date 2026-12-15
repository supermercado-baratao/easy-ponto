'use client'

import { ListOrdered } from 'lucide-react'
import { useActionState, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { getPayrollEventLabel } from '@/app/utils/payroll-export'
import type { TPayrollEventCode } from '@/models/payroll-export/types'
import {
  getPayrollCodeFieldName,
  MAX_PAYROLL_EVENT_CODE_LENGTH
} from '@/models/payroll-export/utils'

import { save } from './actions'
import type { TPayrollCodesFormState } from './types'

const FORM_ID = 'payroll-codes-form'

const toFormValues = (codes: TPayrollEventCode[]): Record<string, string> =>
  Object.fromEntries(
    codes.map((code) => [getPayrollCodeFieldName(code), code.code ?? ''])
  )

// The form lives inside the sheet, so it starts again from the saved codes each time the sheet opens
const PayrollCodesForm = ({
  codes,
  onSaved
}: {
  codes: TPayrollEventCode[]
  onSaved: () => void
}) => {
  const initialState: TPayrollCodesFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const formReference = useRef<HTMLFormElement>(null)
  const values = state.values ?? toFormValues(codes)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Códigos salvos com sucesso!')
      onSaved()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onSaved])

  return (
    <>
      <form
        ref={formReference}
        id={FORM_ID}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {codes.map((code) => {
          const name = getPayrollCodeFieldName(code)
          return (
            <FormField
              key={name}
              name={name}
              label={getPayrollEventLabel(code)}
              maxLength={MAX_PAYROLL_EVENT_CODE_LENGTH}
              autoComplete="off"
              defaultValue={values[name]}
              error={state.errors?.[name]}
            />
          )
        })}
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={FORM_ID}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}

export const PayrollCodesSheet = ({
  codes
}: {
  codes: TPayrollEventCode[]
}) => {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" />}>
        <ListOrdered aria-hidden="true" />
        Códigos da folha
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Códigos da folha</SheetTitle>
          <SheetDescription>
            Informe o código de cada evento no sistema de folha da
            contabilidade. Deixe em branco o que a empresa não usa: um valor sem
            código impede a exportação.
          </SheetDescription>
        </SheetHeader>
        <PayrollCodesForm codes={codes} onSaved={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}
