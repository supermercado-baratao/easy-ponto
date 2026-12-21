import { EmptyList } from '@/app/components/blocks/empty-list'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import type { JustificationType } from '@/infra/database/types'

import { JustificationTypeSheet } from './justification-type-sheet/justification-type-sheet'
import { JustificationTypesTable } from './justification-types-table'
import { CREATE_TYPE_BUTTON_ID } from './utils'

export const MainContent = ({
  types,
  canEdit,
  openCreate
}: {
  types: JustificationType[]
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Tipos de Justificativa">
      {canEdit && (
        <JustificationTypeSheet defaultValues={{}} defaultOpen={openCreate} />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {types.length > 0 ? (
        <JustificationTypesTable types={types} canEdit={canEdit} />
      ) : (
        <EmptyList
          title="Nenhum tipo de justificativa cadastrado"
          description={
            canEdit
              ? 'O tipo diz se a ausência justificada desconta do banco de horas, é abonada ou desconta do salário.'
              : undefined
          }
          create={
            canEdit
              ? {
                  label: 'Cadastrar o primeiro tipo',
                  buttonId: CREATE_TYPE_BUTTON_ID
                }
              : undefined
          }
        />
      )}
    </_MainContent>
  </>
)
