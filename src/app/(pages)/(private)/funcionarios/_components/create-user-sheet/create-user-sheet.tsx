'use client'

import { UserPlus } from 'lucide-react'
import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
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
import { useCreateSheet } from '@/app/hooks/use-create-sheet'
import { showActionError } from '@/app/utils/action-error'
import { highlightRecord } from '@/app/utils/highlight-record'

import { sendToDevice } from '../device-dialog/actions'
import { DeviceFields } from '../user-sheet/device-fields'
import { getUserElementId } from '../users-table'
import { create } from './actions'
import type { TCreateUserFormState } from './types'

const sendCreatedToDevice = async (id: string): Promise<void> => {
  const formData = new FormData()
  formData.set('id', id)
  const result = await sendToDevice({}, formData)
  if (result.success && result.data) {
    showDeviceCommandResults(result.data)
  } else {
    showActionError(result)
  }
}

const CreateUserForm = ({ onSaved }: { onSaved: () => void }) => {
  const initialState: TCreateUserFormState = {}
  const [state, formAction, pending] = useActionState(create, initialState)
  const values = state.values ?? {}
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success && state.data) {
      const { id: userId } = state.data
      toast.success('Funcionário cadastrado com sucesso!', {
        description:
          'Falta enviar para o relógio, para conseguir bater o ponto.',
        action: {
          label: 'Enviar para o relógio',
          onClick: () => void sendCreatedToDevice(userId)
        }
      })
      highlightRecord(getUserElementId(userId))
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
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        <DeviceFields id={id} values={values} errors={state.errors} isNew />
        <FormField
          id={`${id}-admission-date`}
          name="admissionDate"
          type="date"
          label="Admissão"
          defaultValue={values.admissionDate}
          error={state.errors?.admissionDate}
        />
        <FormField
          id={`${id}-payroll-number`}
          name="payrollNumber"
          label="Nº na folha"
          defaultValue={values.payrollNumber}
          error={state.errors?.payrollNumber}
        />
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Cadastrar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}

export const CreateUserSheet = ({
  defaultOpen = false
}: {
  defaultOpen?: boolean
}) => {
  const [open, setOpen] = useCreateSheet(defaultOpen)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button />}>
        <UserPlus aria-hidden="true" />
        Cadastrar funcionário
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Cadastrar funcionário</SheetTitle>
          <SheetDescription>
            Os outros dados são preenchidos depois, na lista.
          </SheetDescription>
        </SheetHeader>
        <CreateUserForm onSaved={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}
