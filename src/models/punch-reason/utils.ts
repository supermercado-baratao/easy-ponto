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
    name: 'Relógio com defeito',
    description:
      'O relógio de ponto não funcionou ou registrou a batida errada. Use para incluir a batida que faltou e para desconsiderar a registrada errada.',
    inclusion: true,
    disregard: true
  },
  {
    name: 'Falta de energia',
    description:
      'O local de trabalho ficou sem energia, e o relógio não registrou as batidas.',
    inclusion: true,
    disregard: false
  },
  {
    name: 'Falta de papel no relógio',
    description:
      'O relógio ficou sem papel para o comprovante e não aceitou as batidas.',
    inclusion: true,
    disregard: false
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

// The default reasons of a clock that recorded nobody, offered first for a possible failure (#343). A company that
// renamed them picks from its whole list
export const CLOCK_FAILURE_REASON_NAMES = [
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
