import { formatCnpj, formatCpf } from '@/app/utils/document'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { formatSynchronizationTime } from '@/app/utils/synchronization'
import { CNPJ_LENGTH } from '@/constants/length'
import type {
  Company,
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  Synchronization
} from '@/infra/database/types'
import { dayjs, toWallClock } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { selectRegimeVersionInEffect } from '@/models/journey-regime/utils'
import { DAY_KINDS, hasOvertimeBands } from '@/models/journey-rules/utils'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'
import type {
  TSynchronizationStatusSummary,
  TSynchronizationSummary
} from '@/models/synchronization/types'
import {
  isSynchronizationOverdue,
  SYNCHRONIZATION_INTERVAL_HOURS
} from '@/models/synchronization/utils'

export const SETTINGS_PARENT = {
  title: 'Configurações',
  path: SETTINGS_PATHS.overview
}

export type TAgentState =
  'no-token' | 'waiting' | 'running' | 'failed' | 'overdue' | 'ok'

export const AGENT_STATE_LABELS: Record<TAgentState, string> = {
  'no-token': 'Agente sem token',
  waiting: 'Aguardando a primeira sincronização',
  running: 'Sincronizando',
  failed: 'Última sincronização falhou',
  overdue: 'Agente sem sincronizar',
  ok: 'Agente funcionando'
}

export const DEVICE_STATE_LABELS: Record<TAgentState, string> = {
  'no-token': 'Sem token',
  waiting: 'Aguardando',
  running: 'Sincronizando',
  failed: 'Falhou',
  overdue: 'Sem sincronizar',
  ok: 'Funcionando'
}

// A failure comes before the overdue warning, so the editor reads the error the agent reported. Without
// any run the agent was never set up, which says more than the overdue warning even past OVERDUE_SYNCHRONIZATION_HOURS (#271)
export const getAgentState = ({
  hasToken,
  status: { last, lastSucceededAt },
  since,
  now
}: {
  hasToken: boolean
  status: TSynchronizationSummary
  since: Date
  now: Date
}): TAgentState => {
  if (!hasToken) return 'no-token'
  if (!last) return 'waiting'
  if (last.status === 'running') return 'running'
  if (last.status === 'failed') return 'failed'
  if (isSynchronizationOverdue({ lastSucceededAt, since, now }))
    return 'overdue'
  return 'ok'
}

// What needs the editor comes first: one device that fails isn't hidden by the ones that work (#346)
const AGENT_STATE_PRIORITY: TAgentState[] = [
  'no-token',
  'failed',
  'overdue',
  'running',
  'waiting',
  'ok'
]

export const getCompanyAgentState = (
  states: TAgentState[]
): TAgentState | null =>
  AGENT_STATE_PRIORITY.find((state) => states.includes(state)) ?? null

export const isAgentWarning = (state: TAgentState): boolean =>
  state !== 'ok' && state !== 'running'

// The agent runs on a timer of its own, which a manual run doesn't move, so the next run is counted from
// the last automatic one
export const getNextAutomaticRun = (
  history: Pick<Synchronization, 'origin' | 'createdAt'>[]
): Date | null => {
  const lastAutomatic = history.find(({ origin }) => origin === 'automatic')
  return lastAutomatic
    ? dayjs(lastAutomatic.createdAt)
        .add(SYNCHRONIZATION_INTERVAL_HOURS, 'hour')
        .toDate()
    : null
}

export type TSummaryItem = { text: string; warning?: boolean }

export type TSectionSummary = {
  title: string
  path: string
  items: TSummaryItem[]
}

const formatDocument = (document: string): string =>
  document.length === CNPJ_LENGTH
    ? `CNPJ ${formatCnpj(document)}`
    : `CPF ${formatCpf(document)}`

const formatInstantDate = (instant: Date): string =>
  toWallClock(instant).format('DD/MM/YYYY')

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const summarizeCertificate = (
  certificate: TSigningCertificateSummary | null,
  now: Date
): TSummaryItem => {
  if (!certificate)
    return { text: 'Certificado digital não enviado', warning: true }
  const validUntil = formatInstantDate(certificate.validUntil)
  return certificate.validUntil < now
    ? { text: `Certificado vencido em ${validUntil}`, warning: true }
    : { text: `Certificado válido até ${validUntil}` }
}

export type TDeviceState = {
  state: TAgentState
  status: TSynchronizationStatusSummary
}

const describeLastSuccess = ({
  lastSucceededAt
}: TSynchronizationSummary): string =>
  lastSucceededAt
    ? `Última sincronização em ${formatSynchronizationTime(lastSucceededAt)}`
    : 'Nenhuma sincronização com sucesso'

const summarizeDevices = (devices: TDeviceState[]): TSummaryItem[] => {
  const agentState = getCompanyAgentState(devices.map(({ state }) => state))
  if (!agentState) return [{ text: 'Relógio não cadastrado', warning: true }]
  if (agentState === 'no-token' || devices.length === 1) {
    const summary = {
      text: AGENT_STATE_LABELS[agentState],
      warning: isAgentWarning(agentState)
    }
    return agentState === 'waiting'
      ? [summary]
      : [summary, { text: describeLastSuccess(devices[0].status) }]
  }
  return devices.map(({ state, status }) => ({
    text: `${status.device.name}: ${DEVICE_STATE_LABELS[state].toLowerCase()}`,
    warning: isAgentWarning(state)
  }))
}

// The regime is the legal ceiling each shift pattern is checked against, not a schedule, and the version in
// effect only repeats the law: only the next one changes the calculations on its own (#271)
const summarizeRegime = (
  versions: Pick<JourneyRegimeVersion, 'startDate' | 'weeklyLimit'>[],
  today: string
): TSummaryItem[] => {
  const next = versions
    .filter(({ startDate }) => startDate > today)
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate))[0]
  if (next)
    return [
      {
        text: `Limite semanal passa a ${minutesToTime(next.weeklyLimit)} em ${formatDate(next.startDate)}`
      }
    ]
  const inEffect = selectRegimeVersionInEffect(versions, today)
  return inEffect
    ? [{ text: `Limite de ${minutesToTime(inEffect.weeklyLimit)} por semana` }]
    : []
}

export const getSectionSummaries = ({
  company,
  certificate,
  devices,
  journeyRules,
  overtimeBands,
  regimeVersions,
  today,
  now
}: {
  company: Pick<Company, 'cpfCnpj'>
  certificate: TSigningCertificateSummary | null
  devices: TDeviceState[]
  journeyRules: Pick<
    JourneyRules,
    'punchTolerance' | 'dailyTolerance' | 'minBreak'
  >
  overtimeBands: Pick<OvertimeBand, 'dayKind'>[]
  regimeVersions: Pick<JourneyRegimeVersion, 'startDate' | 'weeklyLimit'>[]
  today: string
  now: Date
}): TSectionSummary[] => [
  {
    title: 'Empresa',
    path: SETTINGS_PATHS.company,
    items: [
      company.cpfCnpj
        ? { text: formatDocument(company.cpfCnpj) }
        : { text: 'Dados da empresa não preenchidos', warning: true },
      summarizeCertificate(certificate, now)
    ]
  },
  {
    title: 'Relógio de ponto',
    path: SETTINGS_PATHS.device,
    items: summarizeDevices(devices)
  },
  {
    title: 'Regras da jornada',
    path: SETTINGS_PATHS.journeyRules,
    items: [
      {
        text: `Tolerância de ${journeyRules.punchTolerance} min por batida e ${journeyRules.dailyTolerance} min por dia`
      },
      { text: `Intervalo mínimo de ${minutesToTime(journeyRules.minBreak)}` }
    ]
  },
  {
    title: 'Adicionais de hora extra',
    path: SETTINGS_PATHS.overtimeBands,
    items: [
      hasOvertimeBands(overtimeBands)
        ? { text: `Definidos para os ${DAY_KINDS.length} tipos de dia` }
        : { text: 'Falta o adicional de algum tipo de dia', warning: true }
    ]
  },
  {
    title: 'Regime de jornada',
    path: SETTINGS_PATHS.regime,
    items: summarizeRegime(regimeVersions, today)
  },
  {
    title: 'Importação',
    path: SETTINGS_PATHS.import,
    items: [
      {
        text:
          devices.length > 0
            ? 'Relatório do sistema anterior, para a migração'
            : 'Disponível depois de cadastrar o relógio'
      }
    ]
  }
]
