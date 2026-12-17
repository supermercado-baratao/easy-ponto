import {
  type NO_EXCEPTION,
  type TAbsenceFallback,
  type TAbsenceTreatment,
  type TBankBasis,
  type TBankDeadlineMode,
  type TExceptionBasis,
  type THolidayRestMode,
  type THolidayTreatment,
  type TOvertimeDestination,
  type TPartTimeOvertimeDestination,
  type TWeeklyLimitMode,
  type TWeeklyRestLoss,
  type TWeeklyRestMode
} from '@/models/journey-regime/utils'

// The options of the journey regime, shared by its form and the activity log (#226)
export const WEEKLY_LIMIT_MODE_LABELS: Record<TWeeklyLimitMode, string> = {
  week: 'Cada semana (segunda a domingo)',
  'month-average': 'Média semanal do mês'
}

export const WEEKLY_REST_MODE_LABELS: Record<TWeeklyRestMode, string> = {
  week: 'Cada semana (segunda a domingo)',
  'month-average': 'Média do mês (regime compensatório)',
  'week-compensated': 'Cada semana, com a folga movida compensada no mesmo mês'
}

export const OVERTIME_DESTINATION_LABELS: Record<TOvertimeDestination, string> =
  {
    bank: 'Banco de horas',
    pay: 'Pagamento pelos adicionais',
    mixed: 'Pagamento dos adicionais escolhidos, o resto no banco'
  }

export const PART_TIME_OVERTIME_DESTINATION_LABELS: Record<
  TPartTimeOvertimeDestination,
  string
> = {
  pay: 'Pagamento pelos adicionais',
  'next-week': 'Compensação até a semana seguinte'
}

export const BANK_BASIS_LABELS: Record<TBankBasis, string> = {
  collective: 'Acordo ou convenção coletiva, até 1 ano (CLT, art. 59, § 2º)',
  'written-individual':
    'Acordo individual escrito, até 6 meses (CLT, art. 59, § 5º)',
  'same-month':
    'Acordo individual, tácito ou escrito, no mesmo mês (CLT, art. 59, § 6º)'
}

export const BANK_DEADLINE_MODE_LABELS: Record<TBankDeadlineMode, string> = {
  'same-month': 'O mesmo mês',
  months: 'Um número de meses',
  days: 'Um número de dias'
}

export const ABSENCE_TREATMENT_LABELS: Record<TAbsenceTreatment, string> = {
  bank: 'Descontar do banco de horas',
  rest: 'Usar uma folga do mês ainda não concedida',
  salary: 'Descontar do salário'
}

export const ABSENCE_FALLBACK_LABELS: Record<TAbsenceFallback, string> = {
  bank: ABSENCE_TREATMENT_LABELS.bank,
  salary: ABSENCE_TREATMENT_LABELS.salary
}

export const HOLIDAY_TREATMENT_LABELS: Record<THolidayTreatment, string> = {
  overtime: 'Hora extra pelas faixas do feriado',
  rest: 'Crédito de uma folga no banco de horas',
  pay: 'Pagamento em dobro'
}

export const HOLIDAY_REST_MODE_LABELS: Record<THolidayRestMode, string> = {
  schedule: 'O dia de trabalho da escala do funcionário',
  fixed: 'Uma duração fixa'
}

export const EXCEPTION_LABELS: Record<
  TExceptionBasis | typeof NO_EXCEPTION,
  string
> = {
  none: 'Desligado',
  collective: 'Acordo ou convenção coletiva',
  'written-individual': 'Acordo individual escrito'
}

export const WEEKLY_REST_LOSS_LABELS: Record<TWeeklyRestLoss, string> = {
  absence: 'Só a falta descontada do salário',
  'absence-and-lateness':
    'A falta descontada do salário, o atraso e a saída antecipada'
}
