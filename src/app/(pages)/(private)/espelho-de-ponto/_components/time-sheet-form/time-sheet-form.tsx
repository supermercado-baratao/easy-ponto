'use client'

import { Download, FileSignature } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'

import { FormCard, FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { CardContent, CardFooter } from '@/app/components/ui/shadcn/card'
import { useDownload } from '@/app/hooks/use-download'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

const ALL_USERS = null

const TIME_SHEET_URL = '/api/downloads/time-sheet'
const HOURS_EVOLUTION_URL = '/api/downloads/hours-evolution'
const AEJ_URL = '/api/downloads/aej'

const MODELS = {
  'time-sheet': {
    label: 'Espelho de Ponto',
    url: TIME_SHEET_URL,
    buttonLabel: 'Baixar espelho',
    success: 'Espelho de Ponto gerado!'
  },
  'hours-evolution': {
    label: 'Evolução de horas',
    url: HOURS_EVOLUTION_URL,
    buttonLabel: 'Baixar evolução de horas',
    success: 'Evolução de horas gerada!'
  }
} as const

type TModel = keyof typeof MODELS

const DEFAULT_MODEL: TModel = 'time-sheet'

const isModel = (value: string | null): value is TModel =>
  value !== null && Object.hasOwn(MODELS, value)

const SUCCESS_MESSAGES: Record<string, string> = {
  ...Object.fromEntries(
    Object.values(MODELS).map(({ url, success }) => [url, success])
  ),
  [AEJ_URL]: 'AEJ gerado!'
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
  const [initialDate, setInitialDate] = useState(period.initialDate)
  const [finalDate, setFinalDate] = useState(period.finalDate)
  // The selects keep a fixed default value, since the custom Select remounts when it changes, losing the focus
  const [model, setModel] = useState<TModel>(DEFAULT_MODEL)
  const { onSubmit, pendingUrl } = useDownload((result, url) => {
    if (result !== 'saved') return
    toast.success(SUCCESS_MESSAGES[url])
  })
  const pending = !!pendingUrl
  const { url: modelUrl, buttonLabel } = MODELS[model]

  return (
    <FormCard
      title="Período"
      description="O Espelho de Ponto traz cada funcionário numa página. A evolução de horas traz os dias de cada funcionário em colunas, para conferir o período. O AEJ traz todos os funcionários do período, com a assinatura digital."
      className="h-fit max-w-2xl"
    >
      <CardContent>
        <form
          id={`${id}-form`}
          action={modelUrl}
          method="post"
          onSubmit={onSubmit}
          className="flex flex-col gap-4"
          noValidate
        >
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
            id={`${id}-modelo`}
            label="Modelo"
            placeholder="Selecione o modelo"
            defaultValue={DEFAULT_MODEL}
            onValueChange={(value) => {
              if (isModel(value)) setModel(value)
            }}
            options={Object.entries(MODELS).map(([value, { label }]) => ({
              value,
              label
            }))}
          />
          <Select
            id={`${id}-funcionario`}
            name="funcionario"
            label="Funcionário"
            placeholder="Selecione o funcionário"
            defaultValue={ALL_USERS}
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
          formAction={modelUrl}
          disabled={pending}
          focusableWhenDisabled
        >
          {pendingUrl === modelUrl ? (
            <Loader mode="inline" label={buttonLabel} />
          ) : (
            <>
              <Download aria-hidden="true" />
              {buttonLabel}
            </>
          )}
        </Button>
        <Button
          type="submit"
          variant="outline"
          form={`${id}-form`}
          formAction={AEJ_URL}
          disabled={pending || !!aejIssueId}
          aria-describedby={aejIssueId ?? undefined}
          focusableWhenDisabled
        >
          {pendingUrl === AEJ_URL ? (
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
