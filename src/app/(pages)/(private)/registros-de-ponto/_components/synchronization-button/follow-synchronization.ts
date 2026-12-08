import { toast } from 'sonner'

import { showActionError } from '@/app/utils/action-error'
import {
  REQUEST_POLL_INTERVAL_SECONDS,
  REQUEST_START_TIMEOUT_SECONDS,
  STALE_SYNCHRONIZATION_MINUTES
} from '@/models/synchronization/utils'

import { checkSynchronization } from './actions'

const wait = async (seconds: number): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
}

const formatSavedRecords = (count: number): string => {
  if (count === 0) return 'Nenhuma batida nova.'
  return count === 1 ? '1 batida nova.' : `${count} batidas novas.`
}

// The agent runs the synchronization at the store, so the client asks for the run of its request until
// it ends (#206)
export const followSynchronization = async (
  requestId: string
): Promise<void> => {
  const requestedAt = Date.now()
  const elapsed = (): number => (Date.now() - requestedAt) / 1000
  for (;;) {
    const result = await checkSynchronization(requestId)
    if (!result.success) {
      showActionError(result)
      return
    }
    const progress = result.data
    if (!progress && elapsed() > REQUEST_START_TIMEOUT_SECONDS) {
      toast.error('O agente de sincronização não respondeu ao pedido.', {
        description:
          'Confira se o computador da loja está ligado e com internet. As batidas chegam na próxima sincronização automática.'
      })
      return
    }
    if (progress?.status === 'succeeded') {
      toast.success('Sincronização concluída!', {
        description: formatSavedRecords(progress.savedRecords)
      })
      return
    }
    if (progress?.status === 'failed') {
      showActionError({
        message: progress.errorMessage ?? 'A sincronização falhou.',
        action: progress.errorAction ?? undefined
      })
      return
    }
    if (elapsed() > STALE_SYNCHRONIZATION_MINUTES * 60) {
      toast.error('A sincronização está demorando mais que o esperado.', {
        description:
          'O resultado aparece no histórico de Configurações quando ela terminar.'
      })
      return
    }
    await wait(REQUEST_POLL_INTERVAL_SECONDS)
  }
}
