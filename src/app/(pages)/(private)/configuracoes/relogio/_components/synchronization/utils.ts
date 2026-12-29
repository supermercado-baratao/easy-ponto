import { formatSynchronizationTime } from '@/app/utils/synchronization'
import type { TAgentConnectionTest } from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'

// The swap alert leaves the page after the editor answers it, so the focus moves to the table of the devices
export const DEVICES_TABLE_ID = 'company-devices'

export const ADD_DEVICE_BUTTON_ID = 'add-device'

export const RECENT_HISTORY_LENGTH = 5

const ENV_CHECK =
  'Confira se o computador da loja está ligado e se o agente está rodando, e, no arquivo .env do agente, o endereço do Easy Ponto (EASY_PONTO_URL) e o token (EASY_PONTO_TOKEN).'

export const describeLastContact = (lastContactAt: Date | null): string =>
  lastContactAt
    ? `Último contato do agente em ${formatSynchronizationTime(lastContactAt)}.`
    : 'O agente ainda não falou com o Easy Ponto usando este token.'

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
      description:
        'Gere um token acima e informe-o no arquivo .env do agente (EASY_PONTO_TOKEN).'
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
          description: `${lastContact} ${ENV_CHECK}`
        }
  }
  return {
    variant: lastContactAt ? 'default' : 'warning',
    title: 'Esta instalação não consegue chamar o agente',
    description: `Sem a conexão em tempo real, o agente só aparece quando sincroniza: ao iniciar e a cada ${SYNCHRONIZATION_INTERVAL_HOURS} horas. ${lastContact}${lastContactAt ? '' : ` ${ENV_CHECK}`}`
  }
}
