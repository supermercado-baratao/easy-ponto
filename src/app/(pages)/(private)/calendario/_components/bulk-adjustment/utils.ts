import type { TBulkAdjustmentPreview } from '@/models/shift-assignment/types'
import { SHIFT_ADJUSTMENT_KIND_LABELS } from '@/models/shift-assignment/utils'

export const getExclusionLabel = (
  exclusion: TBulkAdjustmentPreview['excluded'][number]
): string => {
  switch (exclusion.reason) {
    case 'adjusted': {
      if (exclusion.origin === 'absence') {
        return 'O dia faz parte da troca de uma falta por folga'
      }
      if (exclusion.origin === 'request') {
        return 'O dia faz parte de uma troca de folga pedida em Meu Ponto'
      }
      return `Já tem um ajuste nesse dia: ${SHIFT_ADJUSTMENT_KIND_LABELS[exclusion.kind]}`
    }
    case 'unassigned': {
      return 'Não tem escala em vigor nesse dia'
    }
    case 'working': {
      return 'Já trabalha nesse dia'
    }
    case 'off': {
      return 'Já está de folga nesse dia'
    }
    case 'many-patterns': {
      return 'Segue mais de uma escala nesse dia. Para escolher a escala, ajuste o dia na grade do funcionário'
    }
  }
}

export const getSavedMessage = (saved: number, excluded: number): string => {
  const message =
    saved === 1
      ? 'Dia ajustado para 1 funcionário'
      : `Dia ajustado para ${saved} funcionários`
  if (excluded === 0) return `${message}!`
  return excluded === 1
    ? `${message}, 1 ficou de fora!`
    : `${message}, ${excluded} ficaram de fora!`
}
