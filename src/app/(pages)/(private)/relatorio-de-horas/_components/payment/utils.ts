import type { HoursBankPayment } from '@/infra/database/types'

import { formatDate, formatSignedMinutes } from '../utils'
import type { TPaymentFormValues } from './types'

export const getPaymentFormValues = (
  payment: HoursBankPayment
): TPaymentFormValues => ({
  id: payment.id,
  date: payment.date,
  minutes: formatSignedMinutes(payment.minutes),
  note: payment.note ?? ''
})

export const getPaymentShortLabel = (payment: HoursBankPayment): string =>
  `${formatDate(payment.date)} (${formatSignedMinutes(payment.minutes)})`

export const getPaymentLabel = (payment: HoursBankPayment): string =>
  `Pagamento de ${getPaymentShortLabel(payment)}${payment.note ? `: ${payment.note}` : ''}`
