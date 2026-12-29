import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import type { TSynchronizationStatusSummary } from '@/models/synchronization/types'

const getLastSuccessText = (lastSucceededAt: Date | null): string =>
  lastSucceededAt
    ? `Última sincronização com sucesso em ${formatSynchronizationTime(lastSucceededAt)}.`
    : 'Nenhuma sincronização com sucesso até agora.'

export type TDeviceSynchronization = TSynchronizationStatusSummary & {
  isOverdue: boolean
}

const DeviceSynchronizationStatus = ({
  synchronization: { device, last, lastSucceededAt, isOverdue },
  isOnly,
  canEdit
}: {
  synchronization: TDeviceSynchronization
  isOnly: boolean
  canEdit: boolean
}) => {
  const deviceName = isOnly ? 'o relógio' : `o relógio ${device.name}`
  if (last?.status === 'failed') {
    return (
      <Alert variant="destructive" role="status">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>
          A sincronização com {deviceName} falhou em{' '}
          {formatSynchronizationTime(last.finishedAt ?? last.createdAt)}
        </AlertTitle>
        <AlertDescription>
          {/* The action leads to the settings, which only an editor reaches */}
          <p>
            {last.errorMessage}{' '}
            {canEdit ? last.errorAction : 'Avise o responsável pela empresa.'}
          </p>
          <p>
            {getLastSuccessText(lastSucceededAt)}
            {canEdit && (
              <>
                {' '}
                <Link href={SETTINGS_PATHS.device} className="underline">
                  Ver o histórico das sincronizações
                </Link>
              </>
            )}
          </p>
        </AlertDescription>
      </Alert>
    )
  }
  if (isOverdue && last?.status !== 'running') {
    return (
      <Alert variant="warning" role="status">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>
          Podem faltar batidas: {deviceName} está sem sincronizar
        </AlertTitle>
        <AlertDescription>
          <p>
            {getLastSuccessText(lastSucceededAt)}{' '}
            {canEdit ? (
              <Link href={SETTINGS_PATHS.device} className="underline">
                Ver o relógio e o agente de sincronização
              </Link>
            ) : (
              'Avise o responsável pela empresa.'
            )}
          </p>
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {!isOnly && `${device.name}: `}
      {last?.status === 'running'
        ? `Sincronizando com ${deviceName}...`
        : getLastSuccessText(lastSucceededAt)}
    </p>
  )
}

// Each device may lack punches on its own, so one that works doesn't hide another that stopped (#346)
export const SynchronizationStatus = ({
  synchronizations,
  canEdit
}: {
  synchronizations: TDeviceSynchronization[]
  canEdit: boolean
}) => (
  <div className="flex flex-col gap-2">
    {synchronizations.map((synchronization) => (
      <DeviceSynchronizationStatus
        key={synchronization.device.id}
        synchronization={synchronization}
        isOnly={synchronizations.length === 1}
        canEdit={canEdit}
      />
    ))}
  </div>
)
