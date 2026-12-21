'use client'

import { ArrowLeftRight } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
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
import { dayjs } from '@/infra/dayjs'
import type { TRotationMember } from '@/models/shift-assignment/types'

import { swapStages } from './actions'
import type { TSwapStagesState } from './types'

const SwapStagesForm = ({
  shiftPatternId,
  members,
  nextMonth,
  onSaved
}: {
  shiftPatternId: string
  members: (TRotationMember & { label: string })[]
  nextMonth: string
  onSaved: () => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const initialState: TSwapStagesState = {}
  const [state, formAction, pending] = useActionState(swapStages, initialState)
  const values = state.values ?? { month: dayjs(nextMonth).format('YYYY-MM') }
  const errors = state.errors ?? {}
  const options = members.map(({ assignmentId, label }) => ({
    value: assignmentId,
    label
  }))

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Etapas trocadas com sucesso!')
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
        <input type="hidden" name="shiftPatternId" value={shiftPatternId} />
        <Select
          id={`${id}-first`}
          name="firstAssignmentId"
          label="Funcionário"
          placeholder="Selecione o funcionário"
          options={options}
          defaultValue={values.firstAssignmentId}
          error={errors.firstAssignmentId}
        />
        <Select
          id={`${id}-second`}
          name="secondAssignmentId"
          label="Troca com"
          placeholder="Selecione o funcionário"
          options={options}
          defaultValue={values.secondAssignmentId}
          error={errors.secondAssignmentId}
        />
        <FormField
          id={`${id}-month`}
          name="month"
          type="month"
          label="A partir de"
          defaultValue={values.month}
          error={errors.month}
        />
        <FormField
          id={`${id}-final-month`}
          name="finalMonth"
          type="month"
          label="Até (opcional)"
          description="Depois desse mês, cada um volta à etapa em que estaria sem a troca. Vazio, a troca continua no revezamento."
          defaultValue={values.finalMonth}
          error={errors.finalMonth}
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
          <PendingContent pending={pending}>Trocar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}

// Two employees swap their times in one action, so a stage is never left without one of them (#300)
export const SwapStagesSheet = ({
  shiftPatternId,
  shiftPatternName,
  members,
  nextMonth
}: {
  shiftPatternId: string
  shiftPatternName: string
  members: (TRotationMember & { label: string })[]
  nextMonth: string
}) => {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Trocar etapas de dois funcionários de ${shiftPatternName}`}
          />
        }
      >
        <ArrowLeftRight aria-hidden="true" />
        Trocar etapas
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Trocar etapas</SheetTitle>
          <SheetDescription>
            {`Os dois funcionários de ${shiftPatternName} trocam de etapa a partir do mês, e cada um assume os horários do outro.`}
          </SheetDescription>
        </SheetHeader>
        <SwapStagesForm
          shiftPatternId={shiftPatternId}
          members={members}
          nextMonth={nextMonth}
          onSaved={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
