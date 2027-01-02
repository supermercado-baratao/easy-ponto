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
import type { TDeviceSummary } from '@/models/device/types'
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

const DeviceCell = ({ device }: { device: TDeviceSummary | undefined }) =>
  device ? (
    <>
      <p>{device.name}</p>
      {device.serialNumber && (
        <p className="font-mono text-muted-foreground">{device.serialNumber}</p>
      )}
    </>
  ) : (
    '—'
  )

export const HistoryTable = ({
  label,
  history,
  devices
}: {
  label: string
  history: Synchronization[]
  devices: Map<string, TDeviceSummary>
}) => (
  <div className="@container">
    <Table stacked="wide" aria-label={label}>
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
            <TableCell label="Origem">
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
            <TableCell label="Situação">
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
            <TableCell label="Relógio">
              <DeviceCell
                device={devices.get(synchronization.deviceId ?? '')}
              />
            </TableCell>
            <TableCell label="NSR">{formatNsrRange(synchronization)}</TableCell>
            <TableCell label="Batidas novas" className="text-right">
              {synchronization.savedRecords}
            </TableCell>
            <TableCell label="Erro" className="min-w-64 whitespace-normal">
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
