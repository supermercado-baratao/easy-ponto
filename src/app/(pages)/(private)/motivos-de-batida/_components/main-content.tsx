import { EmptyList } from '@/app/components/blocks/empty-list'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import type { PunchReason } from '@/infra/database/types'

import { PunchReasonSheet } from './punch-reason-sheet/punch-reason-sheet'
import { PunchReasonsTable } from './punch-reasons-table'
import { CREATE_REASON_BUTTON_ID } from './utils'

export const MainContent = ({
  reasons,
  canEdit,
  openCreate
}: {
  reasons: PunchReason[]
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Motivos de Batida">
      {canEdit && (
        <PunchReasonSheet
          defaultValues={{ inclusion: 'true' }}
          otherNames={reasons.map(({ name }) => name)}
          defaultOpen={openCreate}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {reasons.length > 0 ? (
        <PunchReasonsTable reasons={reasons} canEdit={canEdit} />
      ) : (
        <EmptyList
          title="Nenhum motivo cadastrado"
          description={
            canEdit
              ? 'O motivo aparece na lista ao incluir ou desconsiderar uma batida.'
              : undefined
          }
          create={
            canEdit
              ? {
                  label: 'Cadastrar o primeiro motivo',
                  buttonId: CREATE_REASON_BUTTON_ID
                }
              : undefined
          }
        />
      )}
    </_MainContent>
  </>
)
