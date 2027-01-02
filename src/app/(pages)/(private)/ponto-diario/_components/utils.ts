import type { TAttendanceFilter } from '@/models/daily-attendance/types'

export const ATTENDANCE_FILTER_LABELS: Record<TAttendanceFilter, string> = {
  working: 'Trabalhando',
  'on-break': 'Em intervalo',
  finished: 'Encerrado',
  waiting: 'Aguardando entrada',
  absent: 'Ausente',
  'odd-punches': 'Batidas ímpares',
  justified: 'Justificado',
  'day-off': 'De folga',
  holiday: 'Em feriado',
  'no-schedule': 'Sem escala',
  untracked: 'Sem controle de jornada',
  late: 'Atrasado',
  'early-leave': 'Saiu mais cedo'
}

export const ATTENDANCE_FILTER_PARAMS: Record<TAttendanceFilter, string> = {
  working: 'trabalhando',
  'on-break': 'em-intervalo',
  finished: 'encerrado',
  waiting: 'aguardando',
  absent: 'ausente',
  'odd-punches': 'batidas-impares',
  justified: 'justificado',
  'day-off': 'folga',
  holiday: 'feriado',
  'no-schedule': 'sem-escala',
  untracked: 'sem-controle',
  late: 'atrasado',
  'early-leave': 'saida-antecipada'
}

export const getAttendanceFilterFromParameter = (
  parameter?: string
): TAttendanceFilter | null =>
  (Object.entries(ATTENDANCE_FILTER_PARAMS).find(
    ([, value]) => value === parameter
  )?.[0] as TAttendanceFilter | undefined) ?? null
