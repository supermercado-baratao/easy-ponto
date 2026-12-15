'use client'

import { useActionState, useId, useState } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { useResetKey } from '@/app/hooks/use-reset-key'
import { showActionError } from '@/app/utils/action-error'

import { sendTimeSheetSignature } from './actions'
import type { TSendSignatureState } from './types'

const getSuccessMessage = (sent: number): string =>
  sent === 1
    ? 'Espelho enviado para 1 funcionário!'
    : `Espelho enviado para ${sent} funcionários!`

export const SendForm = ({
  month,
  users,
  fallbackFocusId
}: {
  month: string
  users: { id: string; name: string }[]
  // The form leaves the page once everyone listed was sent, so the focus goes to this heading
  fallbackFocusId: string
}) => {
  const id = useId()
  const [marked, setMarked] = useState(() => users.map(({ id }) => id))
  // The ones sent leave the list with the refresh, so they never stay marked
  const selected = marked.filter((userId) =>
    users.some((user) => user.id === userId)
  )
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TSendSignatureState,
      formData: FormData
    ): Promise<TSendSignatureState> => {
      const result = await sendTimeSheetSignature(previousState, formData)
      if (result.success && result.data) {
        const { sent, withoutAccount } = result.data
        if (selected.length === users.length) {
          document.querySelector<HTMLElement>(`#${fallbackFocusId}`)?.focus()
        }
        toast.success(getSuccessMessage(sent), {
          description:
            withoutAccount.length > 0
              ? `Sem acesso ao Meu Ponto, ficaram de fora: ${withoutAccount.join(', ')}`
              : undefined
        })
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const resetKey = useResetKey(state)
  const toggle = (userId: string, checked: boolean): void =>
    setMarked(
      checked
        ? [...selected, userId]
        : selected.filter((selectedId) => selectedId !== userId)
    )

  return (
    <form
      action={formAction}
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id={`${id}-title`} className="text-base font-medium">
        Enviar para assinatura
      </h2>
      <p className="text-sm text-muted-foreground">
        Os funcionários marcados veem o espelho do mês em Meu Ponto e respondem
        se concordam com ele.
      </p>
      <input type="hidden" name="month" value={month} />
      {selected.map((userId) => (
        <input key={userId} type="hidden" name="userIds[]" value={userId} />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {selected.length} de {users.length} marcados
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMarked(users.map(({ id }) => id))}
          >
            Marcar todos
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMarked([])}
          >
            Desmarcar todos
          </Button>
        </div>
      </div>
      <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border p-3">
        {users.map((user) => (
          <Label key={user.id} className="font-normal">
            <Checkbox
              key={resetKey}
              checked={selected.includes(user.id)}
              onCheckedChange={(checked) => toggle(user.id, checked)}
            />
            {user.name}
          </Label>
        ))}
      </div>
      <div>
        <Button
          type="submit"
          disabled={pending || selected.length === 0}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Enviar</PendingContent>
        </Button>
      </div>
    </form>
  )
}
