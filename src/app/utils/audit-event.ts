import {
  CONTRACT_TYPE_LABELS,
  CONTRACT_VARIANT_LABELS,
  UNTRACKED_REASON_LABELS
} from '@/app/utils/contract-type'
import { DISMISSAL_REASON_LABELS } from '@/app/utils/dismissal'
import {
  HOLIDAY_SCHEDULE_LABELS,
  RECURRENCE_LABELS,
  SCOPE_LABELS
} from '@/app/utils/holiday'
import {
  ABSENCE_FALLBACK_LABELS,
  ABSENCE_TREATMENT_LABELS,
  BANK_BASIS_LABELS,
  BANK_DEADLINE_MODE_LABELS,
  EXCEPTION_LABELS,
  HOLIDAY_REST_MODE_LABELS,
  HOLIDAY_TREATMENT_LABELS,
  OVERTIME_DESTINATION_LABELS,
  PART_TIME_OVERTIME_DESTINATION_LABELS,
  WEEKLY_LIMIT_MODE_LABELS,
  WEEKLY_REST_LOSS_LABELS,
  WEEKLY_REST_MODE_LABELS
} from '@/app/utils/journey-regime'
import { getRoleLabel } from '@/app/utils/member-role'
import { getPayrollEventLabel } from '@/app/utils/payroll-export'
import { SEX_LABELS } from '@/app/utils/user-sex'
import { STATUS_LABELS } from '@/app/utils/user-status'
import type { AuditEvent } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import {
  AUDIT_ENTITY_TYPES,
  type TAuditAction,
  type TAuditEntityType,
  type TAuditValue
} from '@/models/audit-event/utils'
import { DEVICE_MODEL_LABELS } from '@/models/device/utils'
import { DAY_KIND_LABELS } from '@/models/journey-rules/utils'
import { parsePayrollCodeFieldName } from '@/models/payroll-export/utils'
import { SHIFT_ADJUSTMENT_KIND_LABELS } from '@/models/shift-assignment/utils'
import type { TDismissalReason } from '@/models/user/utils'

export const AUDIT_ENTITY_TYPE_LABELS: Record<TAuditEntityType, string> = {
  justification: 'Justificativa',
  'shift-adjustment': 'Ajuste de dia',
  'shift-assignment': 'Vínculo de escala',
  'shift-assignment-stage': 'Etapa do revezamento',
  'shift-pattern': 'Escala',
  'rest-rule-generation': 'Geração das folgas',
  'hours-bank-closing': 'Fechamento do banco de horas',
  'hours-bank-adjustment': 'Ajuste do banco de horas',
  'hours-bank-payment': 'Pagamento de horas do saldo',
  'salary-absence': 'Falta descontada do salário',
  'hours-bank-termination': 'Rescisão',
  user: 'Cadastro do funcionário',
  'user-employment': 'Contrato anterior',
  holiday: 'Feriado',
  'journey-rules': 'Regras da jornada',
  'overtime-bands': 'Percentuais das horas extras',
  'journey-regime-version': 'Regime de jornada',
  member: 'Membro',
  'device-credentials': 'Relógio de ponto',
  'payroll-event-codes': 'Códigos da folha'
}

// The URL names the type in Portuguese, like the other filters
export const AUDIT_ENTITY_TYPE_PARAMS: Record<TAuditEntityType, string> = {
  justification: 'justificativa',
  'shift-adjustment': 'ajuste-de-dia',
  'shift-assignment': 'vinculo-de-escala',
  'shift-assignment-stage': 'etapa-do-revezamento',
  'shift-pattern': 'escala',
  'rest-rule-generation': 'geracao-das-folgas',
  'hours-bank-closing': 'fechamento-do-banco',
  'hours-bank-adjustment': 'ajuste-do-banco',
  'hours-bank-payment': 'pagamento-do-saldo',
  'salary-absence': 'falta-descontada',
  'hours-bank-termination': 'rescisao',
  user: 'funcionario',
  'user-employment': 'contrato-anterior',
  holiday: 'feriado',
  'journey-rules': 'regras-da-jornada',
  'overtime-bands': 'horas-extras',
  'journey-regime-version': 'regime-de-jornada',
  member: 'membro',
  'device-credentials': 'relogio',
  'payroll-event-codes': 'codigos-da-folha'
}

export const getEntityTypeFromParameter = (
  parameter: string | undefined
): TAuditEntityType | undefined =>
  AUDIT_ENTITY_TYPES.find(
    (type) => AUDIT_ENTITY_TYPE_PARAMS[type] === parameter
  )

export const AUDIT_ACTION_LABELS: Record<TAuditAction, string> = {
  create: 'Inclusão',
  update: 'Alteração',
  remove: 'Remoção'
}

export const getAuditActionLabel = (action: string): string =>
  AUDIT_ACTION_LABELS[action as TAuditAction] ?? action

export const getEntityTypeLabel = (entityType: string): string =>
  AUDIT_ENTITY_TYPE_LABELS[entityType as TAuditEntityType] ?? entityType

const NEGATIVE_BALANCE_LABELS: Record<string, string> = {
  waive: 'Zerado',
  discount: 'Descontado'
}

type TFieldFormat = 'duration' | 'time' | 'minutes' | 'percentage' | 'weeks'

type TField = {
  label: string
  format?: TFieldFormat
  values?: Record<string, string>
}

// The fields of every snapshot, by the key the models give them
const FIELDS: Record<string, TField> = {
  type: { label: 'Tipo' },
  startDate: { label: 'Início' },
  endDate: { label: 'Fim' },
  startTime: { label: 'Horário de início' },
  endTime: { label: 'Horário de fim' },
  note: { label: 'Observação' },
  shiftPattern: { label: 'Escala' },
  cycleStartDay: { label: 'Dia do ciclo no início' },
  daysOff: { label: 'Folga fixa' },
  rotationStage: { label: 'Etapa do revezamento no início' },
  month: { label: 'A partir de' },
  stage: { label: 'Etapa' },
  patternKind: {
    label: 'Tipo da escala',
    values: { weekly: 'Semanal', cycle: 'Ciclo em dias' }
  },
  kind: { label: 'Dia', values: SHIFT_ADJUSTMENT_KIND_LABELS },
  pairs: { label: 'Horários' },
  origin: {
    label: 'Origem',
    values: {
      manual: 'Manual',
      rule: 'Regra de folga',
      absence: 'Troca de falta por folga'
    }
  },
  linkedDate: { label: 'Dia trocado' },
  name: { label: 'Nome' },
  monthlyCompensation: { label: 'Compensação mensal (12x36)' },
  compensatedHolidays: { label: 'Feriados compensados' },
  versions: { label: 'Versões' },
  moved: { label: 'Folgas movidas' },
  unmoved: { label: 'Folgas sem destino' },
  removedAdjustments: { label: 'Ajustes removidos' },
  savedAdjustments: { label: 'Ajustes salvos' },
  initial: { label: 'Início do banco' },
  date: { label: 'Data' },
  minutes: { label: 'Horas', format: 'duration' },
  reason: { label: 'Motivo' },
  dismissalReason: {
    label: 'Motivo do desligamento',
    values: DISMISSAL_REASON_LABELS
  },
  finalBalance: { label: 'Saldo final', format: 'duration' },
  discount: { label: 'Desconto', format: 'duration' },
  negativeBalanceTreatment: {
    label: 'Saldo negativo',
    values: NEGATIVE_BALANCE_LABELS
  },
  kept: { label: 'Mantida sem recalcular' },
  pis: { label: 'PIS' },
  cpf: { label: 'CPF' },
  registration: { label: 'Matrícula no relógio' },
  payrollNumber: { label: 'Nº na folha' },
  admissionDate: { label: 'Admissão' },
  position: { label: 'Cargo na folha' },
  payrollPositionActive: { label: 'Cargo na folha ativo' },
  department: { label: 'Departamento' },
  status: { label: 'Situação', values: STATUS_LABELS },
  dismissalDate: { label: 'Data do desligamento' },
  sex: { label: 'Sexo', values: SEX_LABELS },
  contractType: { label: 'Tipo de contrato', values: CONTRACT_TYPE_LABELS },
  untrackedReason: {
    label: 'Inciso do art. 62',
    values: UNTRACKED_REASON_LABELS
  },
  contractVariant: {
    label: 'Limite do contrato',
    values: CONTRACT_VARIANT_LABELS
  },
  contractWeeklyMinutes: {
    label: 'Horas semanais do contrato',
    format: 'duration'
  },
  birthDate: { label: 'Data de nascimento' },
  paidBreakExempt: { label: 'Dispensado das pausas remuneradas' },
  groups: { label: 'Grupos' },
  jobFunctions: { label: 'Funções' },
  scope: { label: 'Abrangência', values: SCOPE_LABELS },
  recurrence: { label: 'Repetição', values: RECURRENCE_LABELS },
  easterOffset: { label: 'Dias a partir da Páscoa' },
  firstYear: { label: 'Primeiro ano' },
  lastYear: { label: 'Último ano' },
  optional: { label: 'Ponto facultativo' },
  punchTolerance: { label: 'Tolerância por batida', format: 'minutes' },
  dailyTolerance: { label: 'Tolerância por dia', format: 'minutes' },
  maxLunch: { label: 'Pausa máxima', format: 'duration' },
  maxDailyJourney: { label: 'Jornada diária máxima', format: 'duration' },
  maxContinuousWork: {
    label: 'Tempo máximo sem pausa',
    format: 'duration'
  },
  minBreak: { label: 'Intervalo mínimo', format: 'duration' },
  minRestBetweenJourneys: {
    label: 'Descanso mínimo entre jornadas',
    format: 'duration'
  },
  maxDailyOvertime: {
    label: 'Horas extras máximas por dia',
    format: 'duration'
  },
  maxBreakShift: {
    label: 'Intervalo fora do horário',
    format: 'minutes'
  },
  maxPaidBreak: {
    label: 'Alerta de pausa remunerada longa',
    format: 'minutes'
  },
  extraMinutesLimit: {
    label: 'Alerta de minutos extras',
    format: 'minutes'
  },
  extraMinutesMinDays: { label: 'Dias com minutos extras no mês' },
  workday: { label: DAY_KIND_LABELS.workday },
  'day-off': { label: DAY_KIND_LABELS['day-off'] },
  holiday: { label: DAY_KIND_LABELS.holiday },
  dailyLimit: { label: 'Limite diário', format: 'duration' },
  weeklyLimit: { label: 'Limite semanal', format: 'duration' },
  weeklyLimitMode: {
    label: 'Medir o limite semanal por',
    values: WEEKLY_LIMIT_MODE_LABELS
  },
  weeklyRests: { label: 'Descansos por semana' },
  weeklyRestMode: {
    label: 'Contar os descansos por',
    values: WEEKLY_REST_MODE_LABELS
  },
  sundayRestInterval: {
    label: 'Intervalo entre domingos de folga',
    format: 'weeks'
  },
  womenSundayRestInterval: {
    label: 'Intervalo entre domingos de folga das mulheres',
    format: 'weeks'
  },
  overtimeDestination: {
    label: 'Destino da hora extra',
    values: OVERTIME_DESTINATION_LABELS
  },
  overtimePolicies: { label: 'Compensação por percentual' },
  bankBasis: { label: 'Base do banco de horas', values: BANK_BASIS_LABELS },
  bankDeadlineMode: {
    label: 'Prazo do banco de horas',
    values: BANK_DEADLINE_MODE_LABELS
  },
  bankDeadlineMonths: { label: 'Meses do prazo do banco de horas' },
  bankDeadlineDays: { label: 'Dias do prazo do banco de horas' },
  bankCeiling: { label: 'Teto do saldo', format: 'duration' },
  bankFloor: { label: 'Piso do saldo negativo', format: 'duration' },
  absenceTreatment: {
    label: 'Falta injustificada',
    values: ABSENCE_TREATMENT_LABELS
  },
  absenceFallback: {
    label: 'Quando não houver folga a usar',
    values: ABSENCE_FALLBACK_LABELS
  },
  holidaySchedule: {
    label: 'Escala no feriado',
    values: HOLIDAY_SCHEDULE_LABELS
  },
  opensAt: { label: 'Abre às', format: 'time' },
  closesAt: { label: 'Fecha às', format: 'time' },
  holidayTreatment: {
    label: 'Feriado trabalhado',
    values: HOLIDAY_TREATMENT_LABELS
  },
  holidayRestMode: {
    label: 'Duração da folga creditada',
    values: HOLIDAY_REST_MODE_LABELS
  },
  holidayRestMinutes: { label: 'Duração fixa da folga', format: 'duration' },
  holidayLimit: { label: 'Limite de horas no feriado', format: 'duration' },
  terminationNegativeBalances: {
    label: 'Saldo negativo na rescisão'
  },
  nightWork: { label: 'Trabalho noturno' },
  nightStart: { label: 'Início do período noturno', format: 'time' },
  nightEnd: { label: 'Fim do período noturno', format: 'time' },
  nightReducedHour: { label: 'Hora noturna reduzida' },
  nightPercentage: { label: 'Adicional noturno', format: 'percentage' },
  nightExtension: { label: 'Prorrogação do horário noturno' },
  partTimeOvertimeDestination: {
    label: 'Hora extra do tempo parcial',
    values: PART_TIME_OVERTIME_DESTINATION_LABELS
  },
  exceptionBasis: {
    label: 'Registro por exceção',
    values: EXCEPTION_LABELS
  },
  paidBreakMax: {
    label: 'Duração máxima da pausa remunerada',
    format: 'minutes'
  },
  weeklyRestLoss: {
    label: 'Perda do descanso semanal remunerado',
    values: WEEKLY_REST_LOSS_LABELS
  },
  role: { label: 'Papel' },
  model: { label: 'Modelo', values: DEVICE_MODEL_LABELS },
  ip: { label: 'IP' },
  active: { label: 'Ativo' },
  login: { label: 'Login' },
  syncStartDate: { label: 'Início da sincronização' }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}T/

const formatNumber = (value: number, format?: TFieldFormat): string => {
  switch (format) {
    case 'duration': {
      const time = minutesToTime(Math.abs(value))
      return value < 0 ? `-${time}` : time
    }
    case 'time': {
      return minutesToTime(value % 1440)
    }
    case 'minutes': {
      return `${value} min`
    }
    case 'percentage': {
      return `${value}%`
    }
    case 'weeks': {
      return value === 1 ? '1 semana' : `${value} semanas`
    }
    default: {
      return String(value)
    }
  }
}

const formatPolicy = ({
  percentage,
  paid,
  ratio
}: Record<string, TAuditValue>): string =>
  paid
    ? `${String(percentage)}%: pago`
    : `${String(percentage)}%: banco, à razão de ${Number(ratio).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`

const formatAuditObject = (
  key: string,
  value: Record<string, TAuditValue>
): string[] => {
  if (key === 'overtimePolicies') return [formatPolicy(value)]
  if (key === 'terminationNegativeBalances') {
    return Object.entries(value).map(
      ([reason, treatment]) =>
        `${DISMISSAL_REASON_LABELS[reason as TDismissalReason] ?? reason}: ${NEGATIVE_BALANCE_LABELS[String(treatment)] ?? String(treatment)}`
    )
  }
  return [JSON.stringify(value)]
}

// One line per item, so a list (the versions of a schedule, the groups) reads in the detail
export const formatAuditValue = (
  key: string,
  value: TAuditValue = null
): string[] => {
  if (value === null || value === '') return ['—']
  if (Array.isArray(value)) {
    return value.length === 0
      ? ['—']
      : value.flatMap((item) => formatAuditValue(key, item))
  }
  if (typeof value === 'boolean') return [value ? 'Sim' : 'Não']
  const field = FIELDS[key] as TField | undefined
  if (typeof value === 'number') return [formatNumber(value, field?.format)]
  if (typeof value === 'object') return formatAuditObject(key, value)
  if (key === 'role') return [getRoleLabel(value)]
  const label = field?.values?.[value]
  if (label) return [label]
  if (DATE_PATTERN.test(value) || DATETIME_PATTERN.test(value)) {
    return [dayjs(value).format('DD/MM/YYYY')]
  }
  return [value]
}

// The codes of the payroll have a key per event, and the overtime and night ones per percentage (#230)
export const getAuditFieldLabel = (key: string): string => {
  const payrollEvent = parsePayrollCodeFieldName(key)
  return (
    FIELDS[key]?.label ??
    (payrollEvent ? `Código: ${getPayrollEventLabel(payrollEvent)}` : key)
  )
}

export type TAuditChange = {
  key: string
  label: string
  before: string[] | null
  after: string[] | null
}

// An inclusion has only the after and a removal only the before
export const getAuditChanges = ({
  before,
  after
}: Pick<AuditEvent, 'before' | 'after'>): TAuditChange[] => {
  const keys = [
    ...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  ]
  return keys.map((key) => ({
    key,
    label: getAuditFieldLabel(key),
    before: before
      ? formatAuditValue(key, before[key] as TAuditValue | undefined)
      : null,
    after: after
      ? formatAuditValue(key, after[key] as TAuditValue | undefined)
      : null
  }))
}
