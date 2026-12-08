'use client'

import { ChevronDown } from 'lucide-react'
import { useActionState, useState, useTransition } from 'react'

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
import type { TSynchronizationRequestState } from './types'

export const SynchronizationButton = () => {
  const [isPeriodOpen, setPeriodOpen] = useState(false)
  const [isFollowing, startFollowing] = useTransition()
  const [, startRequest] = useTransition()

  const follow = (requestId: string): void => {
    startFollowing(async () => {
      await followSynchronization(requestId)
    })
  }

  const [, requestNewRecords, isRequesting] = useActionState(
    async (
      previousState: TSynchronizationRequestState,
      formData: FormData
    ): Promise<TSynchronizationRequestState> => {
      const result = await requestSynchronization(previousState, formData)
      if (result.success && result.data) follow(result.data.requestId)
      else showActionError(result)
      return result
    },
    {}
  )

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
          <DropdownMenuItem
            onClick={() => {
              const formData = new FormData()
              formData.set('kind', 'new')
              startRequest(() => requestNewRecords(formData))
            }}
          >
            Novas batidas
          </DropdownMenuItem>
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
        onRequested={(requestId) => {
          setPeriodOpen(false)
          follow(requestId)
        }}
      />
    </>
  )
}
