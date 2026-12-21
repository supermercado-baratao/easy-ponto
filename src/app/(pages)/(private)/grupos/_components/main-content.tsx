import { EmptyList } from '@/app/components/blocks/empty-list'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import type { UserGroup } from '@/infra/database/types'

import type { TUserGroupRow } from './types'
import { UserGroupSheet } from './user-group-sheet/user-group-sheet'
import { UserGroupsTable } from './user-groups-table'
import { CREATE_GROUP_BUTTON_ID } from './utils'

export const MainContent = ({
  groups,
  rows,
  canEdit,
  openCreate
}: {
  groups: UserGroup[]
  rows: TUserGroupRow[]
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Grupos">
      {canEdit && (
        <UserGroupSheet
          groups={groups}
          defaultValues={{}}
          defaultOpen={openCreate}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {rows.length > 0 ? (
        <UserGroupsTable groups={groups} rows={rows} canEdit={canEdit} />
      ) : (
        <EmptyList
          title="Nenhum grupo cadastrado"
          description={
            canEdit
              ? 'Cadastre os setores e as seções dentro deles e inclua os funcionários em Funcionários.'
              : undefined
          }
          create={
            canEdit
              ? {
                  label: 'Cadastrar o primeiro grupo',
                  buttonId: CREATE_GROUP_BUTTON_ID
                }
              : undefined
          }
        />
      )}
    </_MainContent>
  </>
)
