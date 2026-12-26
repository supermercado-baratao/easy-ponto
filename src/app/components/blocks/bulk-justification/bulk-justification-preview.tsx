import { BulkPreview } from '@/app/components/blocks/bulk-preview'
import { dayjs } from '@/infra/dayjs'
import type { TBulkJustificationPreview } from '@/models/justification/types'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const formatPeriod = (startDate: string, endDate: string): string =>
  startDate === endDate
    ? formatDate(startDate)
    : `${formatDate(startDate)} a ${formatDate(endDate)}`

const getExclusionLabel = (
  exclusion: TBulkJustificationPreview['excluded'][number]
): string =>
  exclusion.reason === 'overlap'
    ? `Já tem uma justificativa nessas datas: ${exclusion.justification.typeName} (${formatPeriod(exclusion.justification.startDate, exclusion.justification.endDate)})`
    : `O banco de horas foi fechado na rescisão de ${formatDate(exclusion.endDate)}`

export const BulkJustificationPreview = ({
  idPrefix,
  preview: { users, excluded }
}: {
  idPrefix: string
  preview: TBulkJustificationPreview
}) => (
  <BulkPreview
    idPrefix={idPrefix}
    summary={{
      one: 'recebe a justificativa',
      many: 'recebem a justificativa'
    }}
    includedTitle="Recebem a justificativa"
    users={users}
    excluded={excluded.map((exclusion) => ({
      user: exclusion.user,
      label: getExclusionLabel(exclusion)
    }))}
  />
)
