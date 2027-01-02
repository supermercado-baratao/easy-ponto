import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { EmptyList } from '@/app/components/blocks/empty-list'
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
import { dayjs } from '@/infra/dayjs'
import type { TDeviceModel, TDeviceSummary } from '@/models/device/types'
import { DEVICE_MODEL_LABELS } from '@/models/device/utils'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import {
  OVERDUE_SYNCHRONIZATION_HOURS,
  SYNCHRONIZATION_HISTORY_LIMIT,
  SYNCHRONIZATION_INTERVAL_HOURS
} from '@/models/synchronization/utils'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

import {
  DEVICE_STATE_LABELS,
  getCompanyAgentState,
  type TAgentState,
  type TDeviceState
} from '../../../_components/utils'
import { ActivationButton } from '../activation-button/activation-button'
import { DeviceSheet } from '../device-sheet/device-sheet'
import { AfdImportButton } from './afd-import-button'
import { ConnectionTest } from './connection-test'
import { DatetimeButton } from './datetime-button'
import { HistorySheet } from './history-sheet'
import { HistoryTable } from './history-table'
import { TokenButton } from './token-button'
import {
  ADD_DEVICE_BUTTON_ID,
  DEVICES_TABLE_ID,
  RECENT_HISTORY_LENGTH
} from './utils'

const STATE_VARIANTS: Record<
  TAgentState,
  'secondary' | 'outline' | 'destructive'
> = {
  'no-token': 'outline',
  waiting: 'outline',
  running: 'outline',
  failed: 'destructive',
  overdue: 'destructive',
  ok: 'secondary'
}

const StateBadge = ({ state }: { state: TAgentState }) => (
  <Badge variant={STATE_VARIANTS[state]}>{DEVICE_STATE_LABELS[state]}</Badge>
)

const getAgentDetail = (
  state: TAgentState,
  devices: TDeviceState[],
  lastContactAt: Date | null
): string | null => {
  const affected = devices.filter((device) => device.state === state)
  const names = affected.map(({ status: { device } }) => device.name).join(', ')
  const suffix = devices.length > 1 ? ` (${names})` : ''
  switch (state) {
    case 'no-token': {
      return 'Gere um token e informe-o no agente.'
    }
    case 'failed': {
      return affected
        .map(({ status: { device, last } }) =>
          devices.length > 1
            ? `${device.name}: ${last?.errorMessage ?? ''}`
            : (last?.errorMessage ?? '')
        )
        .join(' ')
    }
    case 'waiting': {
      // A token copied right with a wrong address left this state as it was, so it says which one it is (#309)
      return lastContactAt
        ? `O agente já falou com o Easy Ponto, mas nenhuma sincronização foi feita até agora${suffix}.`
        : 'Nenhuma sincronização até agora. Instale o agente e informe nele o endereço do Easy Ponto e o token.'
    }
    case 'overdue': {
      return `Mais de ${OVERDUE_SYNCHRONIZATION_HOURS} horas sem uma sincronização com sucesso${suffix}.`
    }
    default: {
      return null
    }
  }
}

const getLastSuccess = (devices: TDeviceState[]): Date | null =>
  devices
    .map(({ status: { lastSucceededAt } }) => lastSucceededAt)
    .filter((instant) => instant !== null)
    .toSorted((a, b) => b.getTime() - a.getTime())[0] ?? null

const formatOptionalTime = (instant: Date | null): string =>
  instant ? formatSynchronizationTime(instant) : '—'

export const AgentStatus = ({
  devices,
  nextRun,
  lastContactAt
}: {
  devices: TDeviceState[]
  nextRun: Date | null
  lastContactAt: Date | null
}) => {
  const state =
    getCompanyAgentState(devices.map((device) => device.state)) ?? 'waiting'
  const detail = getAgentDetail(state, devices, lastContactAt)
  return (
    <dl className="grid gap-x-8 gap-y-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Agente</dt>
        <dd className="flex flex-col items-start gap-1">
          <StateBadge state={state} />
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
          {formatOptionalTime(getLastSuccess(devices))}
        </dd>
      </div>
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Próxima (prevista)</dt>
        <dd className="font-medium">{formatOptionalTime(nextRun)}</dd>
      </div>
      <div className="flex flex-col gap-1">
        <dt className="text-muted-foreground">Relógios ativos</dt>
        <dd className="font-medium">
          {devices.map(({ status: { device } }) => device.name).join(', ')}
        </dd>
      </div>
    </dl>
  )
}

export const AgentSection = ({
  token
}: {
  token: TSynchronizationTokenSummary | null
}) => (
  <SettingsSection
    title="Agente de sincronização"
    action={
      <GuideLink guide="agent" variant="button" className="ml-auto">
        Como instalar o agente
      </GuideLink>
    }
    description={`Programa instalado na loja que envia as batidas ao Easy Ponto a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas.`}
  >
    <SettingsRow
      label="Token do agente"
      description={
        token
          ? `Gerado em ${formatSynchronizationTime(token.createdAt)}. Um novo token desconecta o agente até ser informado nele.`
          : 'É o próximo passo: gere o token e informe-o no agente instalado na loja.'
      }
    >
      <div>
        <TokenButton hasToken={!!token} />
      </div>
    </SettingsRow>
  </SettingsSection>
)

// Apart from the setup, or whoever has just added a clock takes these for steps to do (#361)
export const MaintenanceSection = ({
  token,
  devices,
  datetimeCommands
}: {
  token: TSynchronizationTokenSummary | null
  devices: TDeviceOption[]
  datetimeCommands: TDeviceCommandSummary[]
}) => (
  <SettingsSection title="Manutenção" description="Só quando algo não vai bem.">
    {token && <ConnectionTest lastContactAt={token.lastUsedAt} />}
    {devices.length > 0 && (
      <DatetimeButton devices={devices} commands={datetimeCommands} />
    )}
  </SettingsSection>
)

export const HistorySection = ({
  history,
  devices
}: {
  history: Synchronization[]
  devices: TDeviceSummary[]
}) => {
  const devicesById = new Map(devices.map((device) => [device.id, device]))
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
            devices={devicesById}
          />
          {history.length > RECENT_HISTORY_LENGTH && (
            <div className="pt-2">
              <HistorySheet
                description={`As ${SYNCHRONIZATION_HISTORY_LIMIT} sincronizações mais recentes.`}
              >
                <HistoryTable
                  label="Histórico das sincronizações"
                  history={history}
                  devices={devicesById}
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
  states,
  openCreate
}: {
  devices: TDeviceSummary[]
  states: TDeviceState[]
  openCreate: boolean
}) => (
  <SettingsSection
    title="Relógios da empresa"
    description="As batidas de um relógio continuam guardadas mesmo depois de desativá-lo."
    action={
      <DeviceSheet
        defaultOpen={openCreate}
        isTriggerHidden={devices.length === 0}
      />
    }
  >
    {devices.length === 0 ? (
      <EmptyList
        title="Nenhum relógio cadastrado"
        description="Adicione o relógio de ponto da empresa para receber as batidas dele."
        create={{ label: 'Adicionar relógio', buttonId: ADD_DEVICE_BUTTON_ID }}
      />
    ) : (
      <div className="@container">
        <Table
          stacked="wide"
          id={DEVICES_TABLE_ID}
          tabIndex={-1}
          aria-label="Relógios da empresa"
        >
          <TableHeader>
            <TableRow>
              <TableHead>Relógio</TableHead>
              <TableHead>IP e número de fabricação</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Última sincronização</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {devices.map((device) => {
              const active = states.find(
                ({ status }) => status.device.id === device.id
              )
              return (
                <TableRow key={device.id}>
                  <TableCell>
                    <p className="font-medium">{device.name}</p>
                    <p className="text-muted-foreground">
                      {DEVICE_MODEL_LABELS[device.model as TDeviceModel]}
                    </p>
                    {device.syncStartDate && (
                      <p className="text-muted-foreground">
                        {`Batidas desde ${dayjs(device.syncStartDate).format('DD/MM/YYYY')}`}
                      </p>
                    )}
                  </TableCell>
                  <TableCell
                    label="IP e número de fabricação"
                    className="font-mono"
                  >
                    <p>{device.ip ?? '—'}</p>
                    {device.serialNumber && (
                      <p className="text-muted-foreground">
                        {device.serialNumber}
                      </p>
                    )}
                  </TableCell>
                  <TableCell label="Situação">
                    {active ? (
                      <StateBadge state={active.state} />
                    ) : (
                      <span className="text-muted-foreground">
                        {device.deactivatedAt
                          ? `Desativado em ${formatSynchronizationTime(device.deactivatedAt)}`
                          : 'Desativado'}
                      </span>
                    )}
                  </TableCell>
                  <TableCell label="Última sincronização">
                    <p>
                      {formatOptionalTime(
                        active?.status.lastSucceededAt ?? null
                      )}
                    </p>
                    {device.lastNsr !== null && (
                      <p className="text-muted-foreground">
                        NSR {device.lastNsr}
                      </p>
                    )}
                  </TableCell>
                  <TableCell corner>
                    <div className="flex justify-end">
                      <DeviceSheet device={device} />
                      <ActivationButton
                        id={device.id}
                        name={device.name}
                        isActive={device.deactivatedAt === null}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    )}
  </SettingsSection>
)
