import type { PunchReason } from '@/infra/database/types'
import { REASON_MAX_LENGTH } from '@/models/punch-record/utils'

export const PUNCH_TREATMENTS = ['inclusion', 'disregard'] as const

export type TPunchTreatment = (typeof PUNCH_TREATMENTS)[number]

export const TREATMENT_LABELS: Record<TPunchTreatment, string> = {
  inclusion: 'Incluir',
  disregard: 'Desconsiderar'
}

// A product organization, not a legal one: each company edits, removes and adds its own
export const DEFAULT_PUNCH_REASONS: Pick<
  PunchReason,
  'name' | 'description' | 'inclusion' | 'disregard'
>[] = [
  {
    name: 'Esquecimento',
    description:
      'O funcionário trabalhou, mas esqueceu de registrar a batida no relógio.',
    inclusion: true,
    disregard: false
  },
  {
    name: 'Batida não reconhecida',
    description:
      'O relógio não reconheceu a digital, o rosto ou o crachá do funcionário, e a batida não foi registrada.',
    inclusion: true,
    disregard: false
  },
  {
    name: 'Problema no relógio de ponto',
    description:
      'O relógio falhou, qualquer que seja a causa: defeito, falta de energia ou de papel. Use para incluir a batida que faltou e para desconsiderar a registrada errada.',
    inclusion: true,
    disregard: true
  },
  {
    name: 'Trabalho externo',
    description:
      'O funcionário trabalhou fora da empresa, como numa entrega, no banco ou num curso, sem acesso ao relógio.',
    inclusion: true,
    disregard: false
  },
  {
    name: 'Batida duplicada',
    description:
      'O funcionário registrou a mesma batida mais de uma vez em poucos minutos.',
    inclusion: false,
    disregard: true
  },
  {
    name: 'Batida por engano',
    description:
      'A batida foi registrada sem que o funcionário começasse ou terminasse a jornada ou o intervalo, como ao testar o relógio.',
    inclusion: false,
    disregard: true
  },
  {
    name: 'Identificação errada',
    description:
      'O relógio confundiu a digital, o rosto ou o crachá e registrou a batida em outro funcionário. Desconsidere a batida no funcionário errado e inclua no certo.',
    inclusion: true,
    disregard: true
  },
  {
    name: 'Batida fora do trabalho',
    description:
      'O funcionário bateu o ponto sem estar trabalhando: depois de encerrar a jornada, numa folga, nas férias ou num afastamento, como ao vir fazer compras.',
    inclusion: false,
    disregard: true
  },
  {
    name: 'Funcionário sem cadastro no relógio',
    description:
      'O funcionário ainda não estava cadastrado no relógio, ou foi removido dele, e não conseguiu bater o ponto.',
    inclusion: true,
    disregard: false
  },
  {
    name: 'Horário corrigido',
    description:
      'A batida foi registrada num horário diferente do real. Desconsidere a registrada e inclua a do horário correto.',
    inclusion: true,
    disregard: true
  }
]

// The reasons of a clock that recorded nobody, offered first for a possible failure (#343). Only the first one is
// still a default, since whoever corrects the punch may not know the cause (#361). A company that renamed them picks
// from its whole list
export const CLOCK_FAILURE_REASON_NAMES = [
  'Problema no relógio de ponto',
  'Relógio com defeito',
  'Falta de energia',
  'Falta de papel no relógio'
]

// Matches the unique index of punch_reasons, so "Esquecimento" and "esquecimento" are the same reason
export const isSameReasonName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase()

export const allowsTreatment = (
  reason: Pick<PunchReason, TPunchTreatment>,
  treatment: TPunchTreatment
): boolean => reason[treatment]

export const getTreatmentsLabel = (
  reason: Pick<PunchReason, TPunchTreatment>
): string =>
  PUNCH_TREATMENTS.filter((treatment) => reason[treatment])
    .map((treatment, index) =>
      index === 0
        ? TREATMENT_LABELS[treatment]
        : TREATMENT_LABELS[treatment].toLowerCase()
    )
    .join(' e ')

// The source system's motive may be longer than the AEJ keeps, so it is cut at the limit of a reason
export const toReasonText = (text: string): string =>
  text.trim().replaceAll(/\s+/g, ' ').slice(0, REASON_MAX_LENGTH)

// Words in the name of most reasons, which say nothing about two being alike
const COMMON_WORDS = new Set([
  'batida',
  'batidas',
  'ponto',
  'funcionario',
  'funcionarios',
  'horario',
  'motivo',
  'falta',
  'trabalho'
])

const MIN_WORD_LENGTH = 5

const getNameWords = (name: string): string[] =>
  name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length >= MIN_WORD_LENGTH && !COMMON_WORDS.has(word))

// Only for a warning, so it prefers to point out one too many (#361)
export const findSimilarReasonName = (
  name: string,
  others: string[]
): string | null => {
  const words = getNameWords(name)
  return (
    others.find((other) =>
      getNameWords(other).some((word) => words.includes(word))
    ) ?? null
  )
}
