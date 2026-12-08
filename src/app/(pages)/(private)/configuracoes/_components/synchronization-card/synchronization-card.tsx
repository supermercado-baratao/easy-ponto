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
import type {
  TSynchronizationOrigin,
  TSynchronizationStatus
} from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

import { AfdImportButton } from './afd-import-button'
import { StartDateForm } from './start-date-form'
import { TokenButton } from './token-button'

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

export const SynchronizationCard = ({
  syncStartDate,
  lastNsr,
  token,
  history
}: {
  syncStartDate: string | null
  lastNsr: number | null
  token: TSynchronizationTokenSummary | null
  history: Synchronization[]
}) => (
  <FormCard
    title="Sincronização com o relógio"
    description={`O agente de sincronização, instalado na rede da loja, envia ao Easy Ponto os funcionários e as batidas do relógio a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas e quando alguém sincroniza em Registros de Ponto. Cada sincronização continua do último registro recebido (NSR) e é recusada se faltar algum, para que nenhuma batida se perca.`}
    className="h-fit lg:col-span-2"
  >
    <CardContent className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <StartDateForm
          syncStartDate={syncStartDate}
          hasSynchronized={lastNsr !== null}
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
                Importe as batidas do AFD quando o agente não alcança o relógio.
              </p>
            </div>
            <AfdImportButton />
          </div>
        </div>
      </div>
      {lastNsr !== null && (
        <p className="text-sm text-muted-foreground">
          Último registro recebido: NSR {lastNsr}
        </p>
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
