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
  <>
    <p className="text-sm">
      {users.length === 1
        ? '1 funcionário recebe a justificativa'
        : `${users.length} funcionários recebem a justificativa`}
      {excluded.length > 0 &&
        (excluded.length === 1
          ? ' e 1 fica de fora'
          : ` e ${excluded.length} ficam de fora`)}
      .
    </p>
    {excluded.length > 0 && (
      <section
        aria-labelledby={`${idPrefix}-excluded-title`}
        className="flex flex-col gap-2 text-sm"
      >
        <h3 id={`${idPrefix}-excluded-title`} className="font-medium">
          Ficam de fora
        </h3>
        <ul className="flex flex-col gap-1">
          {excluded.map((exclusion) => (
            <li key={exclusion.user.id}>
              {exclusion.user.name}:{' '}
              <span className="text-muted-foreground">
                {getExclusionLabel(exclusion)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    )}
    {users.length > 0 && (
      <section
        aria-labelledby={`${idPrefix}-included-title`}
        className="flex flex-col gap-2 text-sm"
      >
        <h3 id={`${idPrefix}-included-title`} className="font-medium">
          Recebem a justificativa
        </h3>
        <ul className="flex flex-col gap-1">
          {users.map((user) => (
            <li key={user.id}>{user.name}</li>
          ))}
        </ul>
      </section>
    )}
  </>
)
