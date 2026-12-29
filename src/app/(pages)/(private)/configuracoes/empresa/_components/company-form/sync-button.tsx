import Link from 'next/link'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import type {
  TCompanyChange,
  TDeviceCompanyField
} from '@/models/company/types'

import { loadDeviceChanges, synchronizeFromDevice } from './actions'
import { SyncDialog } from './sync-dialog'

export const SyncButton = ({
  hasDeviceCompany,
  deviceId,
  isFormPending
}: {
  hasDeviceCompany: boolean
  deviceId: string
  isFormPending: boolean
}) => {
  const hintId = useId()
  const [changes, setChanges] = useState<TCompanyChange[]>([])
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isLoading, startLoading] = useTransition()
  const [isSaving, startSaving] = useTransition()

  const loadChanges = (): void => {
    startLoading(async () => {
      const result = await loadDeviceChanges(deviceId || undefined)
      if (!result.success || !result.data) {
        showActionError(result)
        return
      }
      if (result.data.length === 0) {
        toast.info('Os dados da empresa já estão iguais aos do relógio.')
        return
      }
      setChanges(result.data)
      setIsDialogOpen(true)
    })
  }

  const applyChanges = (fields: TDeviceCompanyField[]): void => {
    startSaving(async () => {
      const result = await synchronizeFromDevice(fields, deviceId || undefined)
      if (!result.success) {
        showActionError(result)
        return
      }
      setIsDialogOpen(false)
      toast.success('Dados sincronizados com sucesso!')
    })
  }

  const isPending = isLoading || isFormPending

  return (
    <>
      {!hasDeviceCompany && (
        <p
          id={hintId}
          className="min-w-0 flex-1 basis-64 self-center text-sm text-muted-foreground"
        >
          Os dados do relógio chegam com a primeira sincronização do{' '}
          <Link
            href={SETTINGS_PATHS.device}
            className="text-foreground underline underline-offset-4"
          >
            agente de sincronização
          </Link>
          . Até lá, preencha, salve e envie para o relógio.
        </p>
      )}
      {/* Enabled without the device's copy, since a disabled button ignored the click without a word, and the
      copy may arrive after the page loaded (#315) */}
      <Button
        variant="outline"
        type="button"
        disabled={isPending}
        aria-describedby={hasDeviceCompany ? undefined : hintId}
        focusableWhenDisabled
        onClick={loadChanges}
      >
        <PendingContent pending={isPending}>Trazer do relógio</PendingContent>
      </Button>
      <SyncDialog
        key={changes.map(({ field, device }) => `${field}:${device}`).join(',')}
        open={isDialogOpen}
        changes={changes}
        pending={isSaving}
        onSubmit={applyChanges}
        onCancel={() => setIsDialogOpen(false)}
      />
    </>
  )
}
