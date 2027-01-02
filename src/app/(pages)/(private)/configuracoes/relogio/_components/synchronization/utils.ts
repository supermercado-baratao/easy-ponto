import { formatSynchronizationTime } from '@/app/utils/synchronization'
import type { TAgentConnectionTest } from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'

// The swap alert leaves the page after the editor answers it, so the focus moves to the table of the devices
export const DEVICES_TABLE_ID = 'company-devices'

export const ADD_DEVICE_BUTTON_ID = 'add-device'

export const RECENT_HISTORY_LENGTH = 5

const CHECK = 'Confira se ele está instalado e ligado no computador da loja.'

export const describeLastContact = (lastContactAt: Date | null): string =>
  lastContactAt
    ? `Último contato do agente em ${formatSynchronizationTime(lastContactAt)}.`
    : 'O agente ainda não se conectou.'

// The result stays on the page instead of a toast, so the steps to check can be followed (#309)
export const describeConnectionTest = ({
  hasToken,
  isRealtimeConfigured,
  isConnected,
  lastContactAt
}: TAgentConnectionTest): {
  variant: 'default' | 'warning'
  title: string
  description: string
} => {
  if (!hasToken) {
    return {
      variant: 'warning',
      title: 'Nenhum token gerado',
      description: 'Gere um token acima e informe-o no agente.'
    }
  }
  const lastContact = describeLastContact(lastContactAt)
  if (isRealtimeConfigured) {
    return isConnected
      ? {
          variant: 'default',
          title: 'O agente está conectado',
          description: lastContact
        }
      : {
          variant: 'warning',
          title: 'O agente não está conectado',
          description: `${lastContact} ${CHECK}`
        }
  }
  return {
    variant: lastContactAt ? 'default' : 'warning',
    title: 'Esta instalação não consegue chamar o agente',
    description: `Ele só aparece quando sincroniza, a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas. ${lastContact}${lastContactAt ? '' : ` ${CHECK}`}`
  }
}
