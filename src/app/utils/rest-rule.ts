import type { TRestRuleWithRelations } from '@/infra/database/types'
import type {
  THolidayRestPolicy,
  TRestConstraint,
  TRestConstraintLevel,
  TRestMoveReason,
  TTargetChoice
} from '@/models/rest-rule/utils'

import { getWeekdayLabel } from './weekday'

export const HOLIDAY_REST_LABELS: Record<THolidayRestPolicy, string> = {
  always: 'Sempre conta como folga',
  window: 'Só conta dentro da janela',
  never: 'Nunca conta como folga'
}

export const CONSTRAINT_LABELS: Record<TRestConstraint, string> = {
  'same-month': 'Manter no mesmo mês',
  'blocked-weekdays': 'Dias da semana bloqueados',
  'no-holiday': 'Nunca lançar em feriado',
  'same-load': 'Mesma carga do dia trabalhado',
  'no-consecutive': 'Não folgar em dias seguidos'
}

export const TARGET_CHOICE_LABELS: Record<TTargetChoice, string> = {
  'fewest-off': 'Dia com menos funcionários de folga',
  distance: 'Ordem das distâncias'
}

export const MOVE_REASON_LABELS: Record<TRestMoveReason, string> = {
  'outside-window': 'Fora da janela',
  holiday: 'Em feriado, que continua de folga'
}

export const LEVEL_LABELS: Record<TRestConstraintLevel, string> = {
  required: 'Obrigatória',
  preferred: 'Preferencial'
}

// What the rule leaves where the schedule puts it
export const getKeptSummary = ({
  keptWeekdays,
  excludedUsers
}: Pick<TRestRuleWithRelations, 'keptWeekdays' | 'excludedUsers'>): {
  weekdays: string
  userNames: string
} => ({
  weekdays: keptWeekdays.map((weekday) => getWeekdayLabel(weekday)).join(', '),
  userNames: excludedUsers
    .map(({ user }) => user.name)
    .toSorted((a, b) => a.localeCompare(b, 'pt-BR'))
    .join(', ')
})

export const getConstraintSummary = (
  rule: Pick<TRestRuleWithRelations, 'constraints' | 'blockedWeekdays'>
): string[] =>
  rule.constraints
    .toSorted(
      (a, b) =>
        Number(a.level === 'preferred') - Number(b.level === 'preferred') ||
        (a.position ?? 0) - (b.position ?? 0)
    )
    .map(({ constraint, level, position }) => {
      const name = CONSTRAINT_LABELS[constraint as TRestConstraint]
      const detail =
        constraint === 'blocked-weekdays'
          ? ` (${rule.blockedWeekdays.map((weekday) => getWeekdayLabel(weekday)).join(', ')})`
          : ''
      const levelLabel =
        level === 'preferred'
          ? `Preferencial ${position}`
          : LEVEL_LABELS.required
      return `${levelLabel}: ${name}${detail}`
    })
