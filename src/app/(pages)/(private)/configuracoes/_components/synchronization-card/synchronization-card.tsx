import { FormCard } from '@/app/components/ui/custom/form'
import { Badge } from '@/app/components/ui/shadcn/badge'
import { CardContent } from '@/app/components/ui/shadcn/card'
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
import type { TDeviceModel } from '@/models/device/types'
import { DEVICE_MODEL_LABELS } from '@/models/device/utils'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import type {
  TCompanyDevices,
  TSynchronizationOrigin,
  TSynchronizationStatus
} from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

import { AfdImportButton } from './afd-import-button'
import { DatetimeButton } from './datetime-button'
import { DeviceSwapAlert } from './device-swap-alert'
import { StartDateForm } from './start-date-form'
import { TokenButton } from './token-button'
import { DEVICES_TABLE_ID } from './utils'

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

const DevicesTable = ({
  devices,
  currentDeviceId
}: Pick<TCompanyDevices, 'devices' | 'currentDeviceId'>) => (
  <div className="@container">
    <Table id={DEVICES_TABLE_ID} tabIndex={-1} aria-label="Relógios da empresa">
      <TableHeader>
        <TableRow>
          <TableHead>Relógio</TableHead>
          <TableHead>Número de fabricação</TableHead>
          <TableHead>Situação</TableHead>
          <TableHead>Último NSR recebido</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {devices.map((device) => (
          <TableRow key={device.id}>
            <TableCell>
              {DEVICE_MODEL_LABELS[device.model as TDeviceModel]}
            </TableCell>
            <TableCell className="font-mono">
              {device.serialNumber ?? '—'}
            </TableCell>
            <TableCell>
              {device.id === currentDeviceId ? (
                <Badge variant="secondary">Atual</Badge>
              ) : (
                <span className="text-muted-foreground">
                  {device.replacedAt
                    ? `Substituído em ${formatSynchronizationTime(device.replacedAt)}`
                    : 'Substituído'}
                </span>
              )}
            </TableCell>
            <TableCell>{device.lastNsr ?? '—'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
)

export const SynchronizationCard = ({
  syncStartDate,
  devices: { devices, currentDeviceId, pendingSerialNumber },
  token,
  history,
  datetimeCommand
}: {
  syncStartDate: string | null
  devices: TCompanyDevices
  token: TSynchronizationTokenSummary | null
  history: Synchronization[]
  datetimeCommand: TDeviceCommandSummary | null
}) => {
  const current = devices.find(({ id }) => id === currentDeviceId)
  const serialNumbers = new Map(
    devices.map(({ id, serialNumber }) => [id, serialNumber])
  )
  return (
    <FormCard
      title="Sincronização com o relógio"
      description={`O agente de sincronização, instalado na rede da loja, envia ao Easy Ponto os funcionários e as batidas do relógio a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas e quando alguém sincroniza em Registros de Ponto. Cada sincronização continua do último registro recebido (NSR) do relógio e é recusada se faltar algum, para que nenhuma batida se perca.`}
      className="h-fit lg:col-span-2"
    >
      <CardContent className="flex flex-col gap-6">
        {pendingSerialNumber && (
          <DeviceSwapAlert
            currentSerialNumber={current?.serialNumber ?? null}
            pendingSerialNumber={pendingSerialNumber}
          />
        )}
        <div className="grid gap-6 lg:grid-cols-2">
          <StartDateForm
            syncStartDate={syncStartDate}
            hasSynchronized={(current?.lastNsr ?? null) !== null}
          />
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium">Token do agente</p>
                <p className="text-muted-foreground">
                  {token
                    ? `Gerado em ${formatSynchronizationTime(token.createdAt)}`
                    : 'Nenhum token gerado: o agente não consegue sincronizar.'}
                </p>
              </div>
              <TokenButton hasToken={!!token} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium">Arquivo AFD</p>
                <p className="text-muted-foreground">
                  Importe as batidas do AFD quando o agente não alcança o
                  relógio.
                </p>
              </div>
              <AfdImportButton />
            </div>
            <DatetimeButton command={datetimeCommand} />
          </div>
        </div>
        {devices.length > 0 && (
          <DevicesTable devices={devices} currentDeviceId={currentDeviceId} />
        )}
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma sincronização até agora.
          </p>
        ) : (
          <div className="@container">
            <Table aria-label="Últimas sincronizações">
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
                      {synchronization.periodStart &&
                        synchronization.periodEnd && (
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
        )}
      </CardContent>
    </FormCard>
  )
}
