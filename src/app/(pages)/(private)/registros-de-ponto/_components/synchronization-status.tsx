import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import type { TSynchronizationSummary } from '@/models/synchronization/types'

const getLastSuccessText = (lastSucceededAt: Date | null): string =>
  lastSucceededAt
    ? `Última sincronização com sucesso em ${formatSynchronizationTime(lastSucceededAt)}.`
    : 'Nenhuma sincronização com sucesso até agora.'

export const SynchronizationStatus = ({
  synchronization: { last, lastSucceededAt },
  canEdit
}: {
  synchronization: TSynchronizationSummary
  canEdit: boolean
}) => {
  if (last?.status === 'failed') {
    return (
      <Alert variant="destructive" role="status">
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>
          A sincronização com o relógio falhou em{' '}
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
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {last?.status === 'running'
        ? 'Sincronizando com o relógio...'
        : getLastSuccessText(lastSucceededAt)}
    </p>
  )
}
