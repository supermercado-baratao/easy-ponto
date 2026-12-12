export const JUSTIFICATION_EFFECTS = ['deduct', 'excuse'] as const

export type TJustificationEffect = (typeof JUSTIFICATION_EFFECTS)[number]

export const EFFECT_LABELS: Record<TJustificationEffect, string> = {
  deduct: 'Desconta do banco de horas',
  excuse: 'Abona'
}

export const getEffectLabel = (effect: string): string =>
  EFFECT_LABELS[effect as TJustificationEffect] ?? effect

// The leaves that make the employee lose the vacation of the acquisition period (CLT art. 133, #165)
export const VACATION_EFFECTS = [
  'none',
  'paid-leave',
  'company-shutdown',
  'inss-benefit'
] as const

export type TVacationEffect = (typeof VACATION_EFFECTS)[number]

export const VACATION_EFFECT_LABELS: Record<TVacationEffect, string> = {
  none: 'Nenhum',
  'paid-leave': 'Licença remunerada',
  'company-shutdown': 'Paralisação da empresa',
  'inss-benefit': 'Benefício do INSS'
}

export const getVacationEffectLabel = (vacationEffect: string): string =>
  VACATION_EFFECT_LABELS[vacationEffect as TVacationEffect] ?? vacationEffect

// A product organization, not a legal one, which each company edits to fit its practice
export const DEFAULT_JUSTIFICATION_TYPES: {
  name: string
  description: string
  effect: TJustificationEffect
  vacationEffect: TVacationEffect
  countsAsAbsence: boolean
  requestable: boolean
}[] = [
  {
    name: 'Compensação',
    description:
      'Folga paga com as horas do banco de horas. O tempo da ausência é descontado do saldo do funcionário. Use quando ele deixa de trabalhar em um dia ou turno para compensar horas extras.',
    effect: 'deduct',
    vacationEffect: 'none',
    countsAsAbsence: false,
    requestable: false
  },
  {
    name: 'Abono',
    description:
      'Ausência perdoada pela empresa, sem desconto no banco de horas, quando a lei não garante o direito. Por exemplo, o falecimento de um parente distante ou uma liberação mais cedo. Escreva o motivo na observação da justificativa.',
    effect: 'excuse',
    vacationEffect: 'none',
    countsAsAbsence: false,
    requestable: false
  },
  {
    name: 'Atestado médico',
    description:
      'Ausência por doença, comprovada por atestado médico ou odontológico que afasta o funcionário do trabalho, por dias ou horas. Não desconta do banco de horas. A declaração de comparecimento, que só informa o horário em que ele esteve na consulta, não é atestado.',
    effect: 'excuse',
    vacationEffect: 'none',
    countsAsAbsence: true,
    requestable: false
  },
  {
    name: 'Ausência legal',
    description:
      'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica e até 3 dias a cada 12 meses para exames preventivos de câncer. Use com o comprovante. Ausências fora desses casos são abono.',
    effect: 'excuse',
    vacationEffect: 'none',
    countsAsAbsence: true,
    requestable: false
  },
  {
    name: 'Férias',
    description:
      'Período de férias do funcionário. Não desconta do banco de horas. Use ao registrar as férias planejadas na tela Férias.',
    effect: 'excuse',
    vacationEffect: 'none',
    countsAsAbsence: false,
    requestable: false
  },
  {
    name: 'Licença',
    description:
      'Afastamentos longos previstos em lei, como licença-maternidade ou licença-paternidade. Não desconta do banco de horas. O afastamento com auxílio do INSS por doença ou acidente de trabalho é benefício do INSS.',
    effect: 'excuse',
    vacationEffect: 'none',
    countsAsAbsence: true,
    requestable: false
  },
  {
    name: 'Benefício do INSS',
    description:
      'Afastamento com auxílio do INSS por doença ou acidente de trabalho, a partir do dia em que o INSS paga. Os primeiros 15 dias, pagos pela empresa, são atestado médico. Não desconta do banco de horas. Mais de 180 dias no período aquisitivo, mesmo descontínuos, fazem o funcionário perder as férias dele (art. 133 da CLT).',
    effect: 'excuse',
    vacationEffect: 'inss-benefit',
    countsAsAbsence: true,
    requestable: false
  }
]

// Matches the unique index of justification_types, so "Abono" and "abono" are the same type
export const isSameTypeName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase()
