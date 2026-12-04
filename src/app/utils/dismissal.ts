import { DISMISSAL_REASONS, type TDismissalReason } from '@/models/user/utils'

export const DISMISSAL_REASON_LABELS: Record<TDismissalReason, string> = {
  'without-cause': 'Dispensa sem justa causa',
  resignation: 'Pedido de demissão',
  'with-cause': 'Dispensa por justa causa',
  'mutual-agreement': 'Acordo (CLT, art. 484-A)',
  'fixed-term-end': 'Fim do contrato por prazo determinado'
}

export const DISMISSAL_REASON_OPTIONS = DISMISSAL_REASONS.map((reason) => ({
  value: reason,
  label: DISMISSAL_REASON_LABELS[reason]
}))

export const getDismissalReasonLabel = (reason: string): string =>
  DISMISSAL_REASON_LABELS[reason as TDismissalReason] ?? reason
