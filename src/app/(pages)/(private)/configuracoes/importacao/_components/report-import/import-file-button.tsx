'use client'

import { UploadIcon } from 'lucide-react'
import { toast } from 'sonner'

import { importFile } from './actions'
import { ReportImportForm } from './report-import-form'

const describeSkippedJustifications = (count: number): string | null => {
  if (count === 0) return null
  return count === 1
    ? '1 justificativa não foi importada porque já existe outra no mesmo período.'
    : `${count} justificativas não foram importadas porque já existe outra no mesmo período.`
}

// The AFD may not hold the punch yet, so synchronizing the device and importing again disregards it
const describeSkippedDisregards = (count: number): string | null => {
  if (count === 0) return null
  return count === 1
    ? '1 batida desconsiderada no relatório não foi encontrada. Sincronize o relógio e importe de novo.'
    : `${count} batidas desconsideradas no relatório não foram encontradas. Sincronize o relógio e importe de novo.`
}

export const ImportFileButton = ({
  descriptionId
}: {
  descriptionId: string
}) => (
  <ReportImportForm
    descriptionId={descriptionId}
    action={importFile}
    onSuccess={({ skippedJustifications = 0, skippedDisregards = 0 }) =>
      toast.success('Arquivo importado com sucesso!', {
        description:
          [
            describeSkippedJustifications(skippedJustifications),
            describeSkippedDisregards(skippedDisregards)
          ]
            .filter(Boolean)
            .join(' ') || undefined
      })
    }
  >
    <UploadIcon aria-hidden="true" />
    Importar relatório
  </ReportImportForm>
)
