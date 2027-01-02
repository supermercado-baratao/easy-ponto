import { toast } from 'sonner'

import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { showActionError } from '@/app/utils/action-error'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import {
  REQUEST_POLL_INTERVAL_SECONDS,
  REQUEST_START_TIMEOUT_SECONDS,
  STALE_SYNCHRONIZATION_MINUTES
} from '@/models/synchronization/utils'

import { checkSynchronization } from './actions'
import type {
  TSynchronizationProgress,
  TSynchronizationRequested
} from './types'

const wait = async (seconds: number): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
}

const formatSavedRecords = (count: number): string => {
  if (count === 0) return 'Nenhuma batida nova.'
  return count === 1 ? '1 batida nova.' : `${count} batidas novas.`
}

const byDate = (a: string, b: string): number => a.localeCompare(b)

const getPunchPeriod = (
  runs: TSynchronizationProgress
): TPunchRecordPeriod | null => {
  const periods = runs.flatMap(({ punchPeriod }) => punchPeriod ?? [])
  if (periods.length === 0) return null
  return {
    initialDate: periods
      .map(({ initialDate }) => initialDate)
      .toSorted(byDate)[0],
    finalDate: periods
      .map(({ finalDate }) => finalDate)
      .toSorted(byDate)
      .at(-1)!
  }
}

const showResults = (
  runs: TSynchronizationProgress,
  devices: TDeviceOption[],
  onShowPeriod: (period: TPunchRecordPeriod) => void
): void => {
  const getPrefix = (id: string | null): string => {
    const name = devices.find((device) => device.id === id)?.name
    return name && devices.length > 1 ? `${name}: ` : ''
  }
  const succeeded = runs.filter(({ status }) => status === 'succeeded')
  if (succeeded.length > 0) {
    const period = getPunchPeriod(succeeded)
    toast.success('Sincronização concluída!', {
      // The page may show other days, so the new punches would stay out of sight (#361)
      action: period
        ? { label: 'Ver batidas', onClick: (): void => onShowPeriod(period) }
        : undefined,
      description: succeeded
        .map(
          ({ deviceId, savedRecords }) =>
            `${getPrefix(deviceId)}${formatSavedRecords(savedRecords)}`
        )
        .join(' ')
    })
  }
  for (const run of runs) {
    if (run.status !== 'failed') continue
    showActionError({
      message: `${getPrefix(run.deviceId)}${run.errorMessage ?? 'A sincronização falhou.'}`,
      action: run.errorAction ?? undefined
    })
  }
}

// The agent runs the synchronizations at the store, one device after the other, so the client asks for the runs
// of its request until they end (#206). The wait for the next run counts from the last change, since a device
// that doesn't answer takes minutes
export const followSynchronization = async ({
  requestId,
  devices,
  onShowPeriod
}: TSynchronizationRequested & {
  onShowPeriod: (period: TPunchRecordPeriod) => void
}): Promise<void> => {
  const requestedAt = Date.now()
  let changedAt = requestedAt
  let progress = ''
  const getElapsed = (since: number): number => (Date.now() - since) / 1000
  for (;;) {
    const result = await checkSynchronization(requestId)
    if (!result.success) {
      showActionError(result)
      return
    }
    const runs = result.data ?? []
    const isRunning = runs.some(({ status }) => status === 'running')
    const current = runs.map(({ status }) => status).join(',')
    if (isRunning || current !== progress) changedAt = Date.now()
    progress = current
    if (!isRunning && runs.length >= devices.length) {
      showResults(runs, devices, onShowPeriod)
      return
    }
    if (!isRunning && getElapsed(changedAt) > REQUEST_START_TIMEOUT_SECONDS) {
      showResults(runs, devices, onShowPeriod)
      const unread = devices.filter(({ id }) =>
        runs.every(({ deviceId }) => deviceId !== id)
      )
      toast.error(
        runs.length === 0
          ? 'O agente de sincronização não respondeu ao pedido.'
          : `O agente não leu ${unread.map(({ name }) => name).join(', ')}.`,
        {
          description:
            runs.length === 0
              ? 'Confira se o computador da loja está ligado e com internet. As batidas chegam na próxima sincronização automática.'
              : 'Um agente desatualizado lê um relógio por vez: atualize-o para ler todos no mesmo pedido.'
        }
      )
      return
    }
    if (
      getElapsed(requestedAt) >
      STALE_SYNCHRONIZATION_MINUTES * 60 * devices.length
    ) {
      toast.error('A sincronização está demorando mais que o esperado.', {
        description:
          'O resultado aparece no histórico de Configurações quando ela terminar.'
      })
      return
    }
    await wait(REQUEST_POLL_INTERVAL_SECONDS)
  }
}
