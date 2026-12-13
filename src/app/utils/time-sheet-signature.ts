import { dayjs, toWallClock } from '@/infra/dayjs'
import type { TTimeSheetSignatureStatus } from '@/models/time-sheet-signature/utils'

export const SIGNATURES_PATH = '/assinaturas'

export const getSignaturesPath = (month: string): string =>
  `${SIGNATURES_PATH}?${new URLSearchParams({ mes: month }).toString()}`

export const TIME_SHEET_SIGNATURE_STATUS_LABELS: Record<
  TTimeSheetSignatureStatus,
  string
> = {
  'not-sent': 'Não enviado',
  pending: 'Aguardando',
  agreed: 'Concordou',
  disagreed: 'Discordou',
  outdated: 'Mudou depois da resposta'
}

export const formatSignatureMonth = (month: string): string => {
  const label = dayjs(`${month}-01`).format('MMMM [de] YYYY')
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1)
}

export const formatAnsweredAt = (answeredAt: Date): string =>
  toWallClock(answeredAt).format('DD/MM/YYYY [às] HH:mm')
