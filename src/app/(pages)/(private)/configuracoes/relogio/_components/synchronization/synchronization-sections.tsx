import { GuideLink } from '@/app/components/ui/custom/guide-link'
import {
  SettingsRow,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import type { Synchronization } from '@/infra/database/types'
import type { TDeviceModel } from '@/models/device/types'
import { DEVICE_MODEL_LABELS } from '@/models/device/utils'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import type {
  TCompanyDevices,
  TSynchronizationSummary
} from '@/models/synchronization/types'
import {
  OVERDUE_SYNCHRONIZATION_HOURS,
  SYNCHRONIZATION_HISTORY_LIMIT,
  SYNCHRONIZATION_INTERVAL_HOURS
} from '@/models/synchronization/utils'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

import type { TAgentState } from '../../../_components/utils'
import { AfdImportButton } from './afd-import-button'
import { ConnectionTest } from './connection-test'
import { DatetimeButton } from './datetime-button'
import { HistorySheet } from './history-sheet'
import { HistoryTable } from './history-table'
import { StartDateForm } from './start-date-form'
import { TokenButton } from './token-button'
import { DEVICES_TABLE_ID, RECENT_HISTORY_LENGTH } from './utils'

const AGENT_STATE_BADGES: Record<
  TAgentState,
  { label: string; variant: 'secondary' | 'outline' | 'destructive' }
> = {
  'no-token': { label: 'Sem token', variant: 'outline' },
  waiting: { label: 'Aguardando', variant: 'outline' },
  running: { label: 'Sincronizando', variant: 'outline' },
  failed: { label: 'Falhou', variant: 'destructive' },
  overdue: { label: 'Sem sincronizar', variant: 'destructive' },
  ok: { label: 'Funcionando', variant: 'secondary' }
}

const getAgentDetail = (
  state: TAgentState,
  { last }: TSynchronizationSummary,
  lastContactAt: Date | null
): string | null => {
  switch (state) {
    case 'no-token': {
      return 'Gere um token e informe-o no agente.'
    }
    case 'failed': {
      return last?.errorMessage ?? null
    }
    case 'waiting': {
      // A token copied right with a wrong address left this state as it was, so it says which one it is (#309)
      return lastContactAt
        ? 'O agente já falou com o Easy Ponto, mas nenhuma sincronização foi feita até agora.'
        : 'Nenhuma sincronização até agora. Instale o agente e informe nele o endereço do Easy Ponto e o token.'
    }
    case 'overdue': {
      return `Mais de ${OVERDUE_SYNCHRONIZATION_HOURS} horas sem uma sincronização com sucesso.`
    }
    default: {
      return null
    }
  }
}

const formatOptionalTime = (instant: Date | null): string =>
  instant ? formatSynchronizationTime(instant) : '—'

export const AgentStatus = ({
  state,
  status,
  nextRun,
  currentDevice,
  lastContactAt
}: {
  state: TAgentState
  status: TSynchronizationSummary
  nextRun: Date | null
  currentDevice: TCompanyDevices['devices'][number] | undefined
  lastContactAt: Date | null
}) => {
  const { label, variant } = AGENT_STATE_BADGES[state]
  const detail = getAgentDetail(state, status, lastContactAt)
  return (
    <dl className="grid gap-x-8 gap-y-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Agente</dt>
        <dd className="flex flex-col items-start gap-1">
          <Badge variant={variant}>{label}</Badge>
          {detail && <span className="text-muted-foreground">{detail}</span>}
          {state !== 'no-token' && (
            <span className="text-muted-foreground">
              {lastContactAt
                ? `Último contato em ${formatSynchronizationTime(lastContactAt)}`
                : 'Nenhum contato com este token'}
            </span>
          )}
        </dd>
      </div>
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Última sincronização</dt>
        <dd className="font-medium">
          {formatOptionalTime(status.lastSucceededAt)}
        </dd>
      </div>
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Próxima (prevista)</dt>
        <dd className="font-medium">{formatOptionalTime(nextRun)}</dd>
      </div>
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Relógio atual</dt>
        <dd className="font-medium">
          {currentDevice ? (
            <>
              {DEVICE_MODEL_LABELS[currentDevice.model as TDeviceModel]}
              {currentDevice.serialNumber && (
                <span className="block font-mono font-normal text-muted-foreground">
                  {currentDevice.serialNumber}
                </span>
              )}
            </>
          ) : (
            '—'
          )}
        </dd>
      </div>
    </dl>
  )
}

export const AgentSection = ({
  token,
  syncStartDate,
  hasSynchronized,
  datetimeCommand
}: {
  token: TSynchronizationTokenSummary | null
  syncStartDate: string | null
  hasSynchronized: boolean
  datetimeCommand: TDeviceCommandSummary | null
}) => (
  <SettingsSection
    title="Agente de sincronização"
    action={
      <GuideLink guide="agent" variant="button" className="ml-auto">
        Como instalar o agente
      </GuideLink>
    }
    description={`O programa instalado na rede da loja, que envia ao Easy Ponto os funcionários e as batidas do relógio a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas e quando alguém sincroniza em Registros de Ponto. Cada sincronização continua do último registro recebido (NSR) do relógio e é recusada se faltar algum, para que nenhuma batida se perca.`}
  >
    <SettingsRow
      label="Token do agente"
      description={
        token
          ? `Gerado em ${formatSynchronizationTime(token.createdAt)}. Um novo token desconecta o agente até ser informado nele.`
          : 'Nenhum token gerado: o agente não consegue sincronizar.'
      }
    >
      <div>
        <TokenButton hasToken={!!token} />
      </div>
    </SettingsRow>
    <ConnectionTest lastContactAt={token?.lastUsedAt ?? null} />
    <StartDateForm
      syncStartDate={syncStartDate}
      hasSynchronized={hasSynchronized}
    />
    <DatetimeButton command={datetimeCommand} />
  </SettingsSection>
)

export const HistorySection = ({
  history,
  devices
}: {
  history: Synchronization[]
  devices: TCompanyDevices['devices']
}) => {
  const serialNumbers = new Map(
    devices.map(({ id, serialNumber }) => [id, serialNumber])
  )
  return (
    <SettingsSection
      title="Últimas sincronizações"
      description="Quando o agente não alcança o relógio, importe as batidas do AFD exportado nele."
      action={<AfdImportButton />}
    >
      {history.length === 0 ? (
        <p className="border-t pt-4 text-sm text-muted-foreground">
          Nenhuma sincronização até agora.
        </p>
      ) : (
        <>
          <HistoryTable
            label="Últimas sincronizações"
            history={history.slice(0, RECENT_HISTORY_LENGTH)}
            serialNumbers={serialNumbers}
          />
          {history.length > RECENT_HISTORY_LENGTH && (
            <div className="pt-2">
              <HistorySheet
                description={`As ${SYNCHRONIZATION_HISTORY_LIMIT} sincronizações mais recentes.`}
              >
                <HistoryTable
                  label="Histórico das sincronizações"
                  history={history}
                  serialNumbers={serialNumbers}
                />
              </HistorySheet>
            </div>
          )}
        </>
      )}
    </SettingsSection>
  )
}

export const DevicesSection = ({
  devices,
  currentDeviceId
}: Pick<TCompanyDevices, 'devices' | 'currentDeviceId'>) => (
  <SettingsSection
    title="Relógios da empresa"
    description="Cada relógio usado guarda as próprias batidas, mesmo depois de substituído."
  >
    <div className="@container">
      <Table
        id={DEVICES_TABLE_ID}
        tabIndex={-1}
        aria-label="Relógios da empresa"
      >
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
  </SettingsSection>
)
