import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import {
  formatSynchronizationPeriod,
  formatSynchronizationTime,
  SYNCHRONIZATION_ORIGIN_LABELS,
  SYNCHRONIZATION_STATUS_LABELS
} from '@/app/utils/synchronization'
import type { Synchronization } from '@/infra/database/types'
import type {
  TSynchronizationOrigin,
  TSynchronizationStatus
} from '@/models/synchronization/types'

const STATUS_VARIANTS: Record<
  TSynchronizationStatus,
  'secondary' | 'outline' | 'destructive'
> = {
  running: 'outline',
  succeeded: 'secondary',
  failed: 'destructive'
}

const formatNsrRange = ({
  firstNsr,
  lastNsr
}: Pick<Synchronization, 'firstNsr' | 'lastNsr'>): string => {
  if (firstNsr === null || lastNsr === null) return '—'
  return firstNsr === lastNsr ? String(firstNsr) : `${firstNsr} a ${lastNsr}`
}

export const HistoryTable = ({
  label,
  history,
  serialNumbers
}: {
  label: string
  history: Synchronization[]
  serialNumbers: Map<string, string | null>
}) => (
  <div className="@container">
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Início</TableHead>
          <TableHead>Origem</TableHead>
          <TableHead>Situação</TableHead>
          <TableHead>Relógio</TableHead>
          <TableHead>NSR</TableHead>
          <TableHead className="text-right">Batidas novas</TableHead>
          <TableHead>Erro</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {history.map((synchronization) => (
          <TableRow key={synchronization.id}>
            <TableCell>
              {formatSynchronizationTime(synchronization.createdAt)}
            </TableCell>
            <TableCell>
              <p>
                {
                  SYNCHRONIZATION_ORIGIN_LABELS[
                    synchronization.origin as TSynchronizationOrigin
                  ]
                }
              </p>
              {synchronization.periodStart && synchronization.periodEnd && (
                <p className="text-muted-foreground">
                  {formatSynchronizationPeriod({
                    start: synchronization.periodStart,
                    end: synchronization.periodEnd
                  })}
                </p>
              )}
            </TableCell>
            <TableCell>
              <Badge
                variant={
                  STATUS_VARIANTS[
                    synchronization.status as TSynchronizationStatus
                  ]
                }
              >
                {
                  SYNCHRONIZATION_STATUS_LABELS[
                    synchronization.status as TSynchronizationStatus
                  ]
                }
              </Badge>
            </TableCell>
            <TableCell className="font-mono">
              {(synchronization.deviceId &&
                serialNumbers.get(synchronization.deviceId)) ??
                '—'}
            </TableCell>
            <TableCell>{formatNsrRange(synchronization)}</TableCell>
            <TableCell className="text-right">
              {synchronization.savedRecords}
            </TableCell>
            <TableCell className="min-w-64 whitespace-normal">
              {synchronization.errorMessage && (
                <>
                  <p>{synchronization.errorMessage}</p>
                  {synchronization.errorAction && (
                    <p className="text-muted-foreground">
                      {synchronization.errorAction}
                    </p>
                  )}
                </>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
)
