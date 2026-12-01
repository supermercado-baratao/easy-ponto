'use client'

import { Download, FileSignature } from 'lucide-react'
import { useActionState, useEffect, useId, useState } from 'react'
import { toast } from 'sonner'

import { FormCard, FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { CardContent, CardFooter } from '@/app/components/ui/shadcn/card'
import { showActionError } from '@/app/utils/action-error'
import { saveDownload } from '@/app/utils/download'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { downloadAej, downloadTimeSheet } from './actions'
import type { TDownloadState } from './types'

const ALL_USERS = null

const useDownload = (
  action: (
    state: TDownloadState,
    formData: FormData
  ) => Promise<TDownloadState>,
  successMessage: string
): [(formData: FormData) => void, boolean] => {
  const initialState: TDownloadState = {}
  const [state, formAction, pending] = useActionState(action, initialState)

  useEffect(() => {
    if (pending) return
    if (state.success && state.data) {
      saveDownload(state.data)
      toast.success(successMessage)
      return
    }
    showActionError(state)
  }, [pending, state, successMessage])

  return [formAction, pending]
}

export const TimeSheetForm = ({
  users,
  period,
  aejIssueId
}: {
  users: { id: string; name: string; inactive: boolean }[]
  period: TPunchRecordPeriod
  // The alert that says why the AEJ can't be generated yet, which describes its disabled button
  aejIssueId: string | null
}) => {
  const id = useId()
  // React resets a form after its action, so the fields are controlled to keep them between downloads
  const [initialDate, setInitialDate] = useState(period.initialDate)
  const [finalDate, setFinalDate] = useState(period.finalDate)
  const [userId, setUserId] = useState<string | null>(ALL_USERS)
  const [timeSheetAction, timeSheetPending] = useDownload(
    downloadTimeSheet,
    'Espelho de Ponto gerado!'
  )
  const [aejAction, aejPending] = useDownload(downloadAej, 'AEJ gerado!')
  const pending = timeSheetPending || aejPending

  return (
    <FormCard
      title="Período"
      description="O espelho traz cada funcionário numa página. O AEJ traz todos os funcionários do período, com a assinatura digital."
      className="h-fit max-w-2xl"
    >
      <CardContent>
        <form id={`${id}-form`} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id={`${id}-inicio`}
              name="inicio"
              type="date"
              label="Início"
              required
              value={initialDate}
              onChange={(event) => setInitialDate(event.target.value)}
            />
            <FormField
              id={`${id}-fim`}
              name="fim"
              type="date"
              label="Fim"
              required
              value={finalDate}
              onChange={(event) => setFinalDate(event.target.value)}
            />
          </div>
          <Select
            id={`${id}-funcionario`}
            name="funcionario"
            label="Funcionário do espelho"
            placeholder="Selecione o funcionário"
            defaultValue={userId}
            onValueChange={setUserId}
            options={[
              { value: ALL_USERS, label: 'Todos os funcionários' },
              ...users.map(({ id: userId, name, inactive }) => ({
                value: userId,
                label: inactive ? `${name} (inativo)` : name
              }))
            ]}
          />
        </form>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button
          type="submit"
          form={`${id}-form`}
          formAction={timeSheetAction}
          disabled={pending}
          focusableWhenDisabled
        >
          {timeSheetPending ? (
            <Loader mode="inline" label="Baixar espelho" />
          ) : (
            <>
              <Download aria-hidden="true" />
              Baixar espelho
            </>
          )}
        </Button>
        <Button
          type="submit"
          variant="outline"
          form={`${id}-form`}
          formAction={aejAction}
          disabled={pending || !!aejIssueId}
          aria-describedby={aejIssueId ?? undefined}
          focusableWhenDisabled
        >
          {aejPending ? (
            <Loader mode="inline" label="Baixar AEJ" />
          ) : (
            <>
              <FileSignature aria-hidden="true" />
              Baixar AEJ
            </>
          )}
        </Button>
      </CardFooter>
    </FormCard>
  )
}
