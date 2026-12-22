'use client'

import { Info, TriangleAlert } from 'lucide-react'
import { useActionState } from 'react'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { SettingsRow } from '@/app/components/ui/custom/settings'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { testAgentConnection } from './actions'
import type { TAgentConnectionTestState } from './types'
import { describeConnectionTest, describeLastContact } from './utils'

const DESCRIPTION_ID = 'agent-connection-description'

export const ConnectionTest = ({
  lastContactAt
}: {
  lastContactAt: Date | null
}) => {
  const [state, formAction, pending] = useActionState(
    async (): Promise<TAgentConnectionTestState> => {
      const result = await testAgentConnection()
      if (!result.success) showActionError(result)
      return result
    },
    {}
  )
  const result = !pending && state.data && describeConnectionTest(state.data)
  const Icon = result && result.variant === 'warning' ? TriangleAlert : Info

  return (
    <SettingsRow
      label="Conexão com o agente"
      description={describeLastContact(lastContactAt)}
      descriptionId={DESCRIPTION_ID}
    >
      <form action={formAction}>
        <Button
          type="submit"
          variant="outline"
          disabled={pending}
          focusableWhenDisabled
          aria-describedby={DESCRIPTION_ID}
        >
          <PendingContent pending={pending}>Testar conexão</PendingContent>
        </Button>
      </form>
      {/* A live region that arrives filled is often not read, so it stays on the page and only its
      content changes */}
      <div role="status" className="empty:hidden">
        {result && (
          <Alert variant={result.variant} role={undefined}>
            <Icon aria-hidden="true" />
            <AlertTitle>{result.title}</AlertTitle>
            <AlertDescription>{result.description}</AlertDescription>
          </Alert>
        )}
      </div>
    </SettingsRow>
  )
}
