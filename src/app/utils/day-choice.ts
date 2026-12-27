export const DAY_CHOICES = ['schedule', 'work', 'off', 'custom'] as const

export type TDayChoice = (typeof DAY_CHOICES)[number]

export const isDayChoice = (
  value: string | null | undefined
): value is TDayChoice => DAY_CHOICES.includes(value as TDayChoice)

export const DAY_CHOICE_LABELS: Record<TDayChoice, string> = {
  schedule: 'Seguir a escala',
  work: 'Trabalho',
  off: 'Folga',
  custom: 'Outra carga'
}

export const DAY_CHOICE_DESCRIPTIONS: Record<TDayChoice, string> = {
  schedule: 'O dia volta a seguir a escala do funcionário.',
  work: 'Um dia de folga vira dia de trabalho, com o horário mais comum da escala. No feriado de folga, o horário é o do próprio dia.',
  off: 'O dia vira folga, sem carga.',
  custom:
    'O dia tem os horários informados abaixo, com até 3 pares de entrada e saída.'
}
