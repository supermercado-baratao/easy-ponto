'use client'

import { ChevronDown } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useActionState, useState, useTransition } from 'react'

import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import { showActionError } from '@/app/utils/action-error'

import { requestSynchronization } from './actions'
import { followSynchronization } from './follow-synchronization'
import { PeriodDialog } from './period-dialog'
import type {
  TSynchronizationRequested,
  TSynchronizationRequestState
} from './types'

export const SynchronizationButton = ({
  devices
}: {
  devices: TDeviceOption[]
}) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPeriodOpen, setPeriodOpen] = useState(false)
  const [isFollowing, startFollowing] = useTransition()
  const [, startRequest] = useTransition()

  const follow = (requested: TSynchronizationRequested): void => {
    startFollowing(async () => {
      await followSynchronization({
        ...requested,
        onShowPeriod: ({ initialDate, finalDate }) => {
          const params = new URLSearchParams(searchParams)
          params.set('inicio', initialDate)
          params.set('fim', finalDate)
          router.push(`/registros-de-ponto?${params}`)
        }
      })
    })
  }

  const [, requestNewRecords, isRequesting] = useActionState(
    async (
      previousState: TSynchronizationRequestState,
      formData: FormData
    ): Promise<TSynchronizationRequestState> => {
      const result = await requestSynchronization(previousState, formData)
      if (result.success && result.data) follow(result.data)
      else showActionError(result)
      return result
    },
    {}
  )

  const requestNew = (deviceId = ''): void => {
    const formData = new FormData()
    formData.set('kind', 'new')
    formData.set('deviceId', deviceId)
    startRequest(() => requestNewRecords(formData))
  }

  const isSynchronizing = isRequesting || isFollowing

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              disabled={isSynchronizing}
              focusableWhenDisabled
            />
          }
        >
          {isSynchronizing ? (
            <>
              <Loader mode="inline" />
              Sincronizando…
            </>
          ) : (
            <>
              Sincronizar
              <ChevronDown aria-hidden="true" />
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => requestNew()}>
            {devices.length > 1
              ? 'Novas batidas de todos os relógios'
              : 'Novas batidas'}
          </DropdownMenuItem>
          {devices.length > 1 &&
            devices.map(({ id, name }) => (
              <DropdownMenuItem key={id} onClick={() => requestNew(id)}>
                {`Novas batidas de ${name}`}
              </DropdownMenuItem>
            ))}
          <DropdownMenuItem onClick={() => setPeriodOpen(true)}>
            Período…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Focus goes back to the trigger, whose new name screen readers don't announce */}
      <span role="status" className="sr-only">
        {isSynchronizing ? 'Sincronizando com o relógio de ponto…' : ''}
      </span>
      <PeriodDialog
        open={isPeriodOpen}
        onOpenChange={setPeriodOpen}
        devices={devices}
        onRequested={(requested) => {
          setPeriodOpen(false)
          follow(requested)
        }}
      />
    </>
  )
}
