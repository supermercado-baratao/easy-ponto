import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import type { PunchReason } from '@/infra/database/types'

import { PunchReasonSheet } from './punch-reason-sheet/punch-reason-sheet'
import { PunchReasonsTable } from './punch-reasons-table'

export const MainContent = ({
  reasons,
  canEdit
}: {
  reasons: PunchReason[]
  canEdit: boolean
}) => (
  <>
    <Header title="Motivos de Batida">
      {canEdit && <PunchReasonSheet defaultValues={{ inclusion: 'true' }} />}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {reasons.length > 0 ? (
        <PunchReasonsTable reasons={reasons} canEdit={canEdit} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhum motivo cadastrado
        </p>
      )}
    </_MainContent>
  </>
)
