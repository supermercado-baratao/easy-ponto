'use client'

import { TriangleAlert, UploadIcon } from 'lucide-react'
import { useId, useRef } from 'react'

import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { SettingsRow } from '@/app/components/ui/custom/settings'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type { TFileReview } from '@/models/synchronization/types'
import { ReportFileTooLargeError } from '@/models/time-card-report/errors'
import {
  isReportFileTooLarge,
  MAX_REPORT_FILE_MEGABYTES
} from '@/models/time-card-report/utils'

import { ReportFormatSelect } from './report-format-select'
import { StepSection } from './step-section'
import { formatCount, formatDate } from './utils'

export const FileStep = ({
  active,
  focusOnActive,
  fileName,
  result,
  pending,
  onFile,
  onContinue
}: {
  active: boolean
  focusOnActive: boolean
  fileName: string | null
  result: TFileReview | null
  pending: boolean
  onFile: (file: File, format: string) => void
  onContinue: () => void
}) => {
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const inputReference = useRef<HTMLInputElement>(null)

  const readFile = (): void => {
    if (!formReference.current) return
    const formData = new FormData(formReference.current)
    const file = formData.get('file') as File
    // Cleared, so choosing the same file again reads it again
    if (inputReference.current) inputReference.current.value = ''
    if (file.size === 0) return
    // Vercel refuses the request before the action runs, which the client would only see as a
    // failed request
    if (isReportFileTooLarge(file)) {
      const { message, action } = new ReportFileTooLargeError()
      showActionError({ message, action })
      return
    }
    onFile(file, String(formData.get('format')))
  }

  return (
    <StepSection
      title="Arquivo"
      description="Escolha o relatório do sistema anterior. Nada dele é salvo antes da confirmação na revisão."
      active={active}
      focusOnActive={focusOnActive}
      footer={
        result &&
        result.employees.length > 0 && (
          <Button type="button" disabled={pending} onClick={onContinue}>
            Continuar
          </Button>
        )
      }
    >
      <SettingsRow
        label="Relatório Cartão Ponto"
        description={`Em .xls, .xlsx ou .csv, com até ${MAX_REPORT_FILE_MEGABYTES} MB.`}
        descriptionId={`${id}-description`}
      >
        <form ref={formReference} className="flex flex-wrap items-center gap-2">
          <ReportFormatSelect disabled={pending} />
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            focusableWhenDisabled
            aria-describedby={`${id}-description`}
            onClick={() => inputReference.current?.click()}
          >
            <PendingContent pending={pending}>
              <UploadIcon aria-hidden="true" />
              {result ? 'Escolher outro relatório' : 'Escolher relatório'}
            </PendingContent>
          </Button>
          <FieldInput
            ref={inputReference}
            type="file"
            name="file"
            accept=".xls,.xlsx,.csv"
            className="hidden"
            onChange={readFile}
          />
        </form>
      </SettingsRow>
      <div aria-live="polite" className="flex flex-col gap-4 text-sm">
        {result && (
          <>
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">Arquivo</dt>
              <dd className="break-all">{fileName}</dd>
              <dt className="text-muted-foreground">Período</dt>
              <dd>
                {formatDate(result.period.startDate)} a{' '}
                {formatDate(result.period.endDate)}
              </dd>
              <dt className="text-muted-foreground">
                Encontrados no Easy Ponto
              </dt>
              <dd>
                {formatCount(
                  result.employees.length,
                  'funcionário',
                  'funcionários'
                )}
              </dd>
            </dl>
            {result.employees.length > 0 && (
              <details>
                <summary className="cursor-pointer">
                  Ver os funcionários encontrados
                </summary>
                <ul className="mt-2 columns-1 gap-6 sm:columns-2">
                  {result.employees.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </details>
            )}
            {result.ignoredEmployees.length > 0 && (
              <Alert variant="warning">
                <TriangleAlert aria-hidden="true" />
                <AlertTitle>
                  {result.employees.length === 0
                    ? 'Nenhum funcionário do relatório tem cadastro'
                    : 'Funcionários sem cadastro ficam de fora'}
                </AlertTitle>
                <AlertDescription>
                  <p>
                    Os dados destes funcionários não são importados. Se algum
                    deveria entrar, sincronize o relógio ou confira o CPF e o
                    nome no cadastro, e escolha o relatório de novo.
                  </p>
                  <ul className="list-disc pl-4">
                    {result.ignoredEmployees.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </>
        )}
      </div>
    </StepSection>
  )
}
