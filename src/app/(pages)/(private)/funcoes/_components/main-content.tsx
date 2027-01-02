import { EmptyList } from '@/app/components/blocks/empty-list'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'

import { AddPayrollPositionsButton } from './add-payroll-positions-button/add-payroll-positions-button'
import { JobFunctionSheet } from './job-function-sheet/job-function-sheet'
import { JobFunctionsTable } from './job-functions-table'
import type { TJobFunctionRow } from './types'
import { CREATE_FUNCTION_BUTTON_ID } from './utils'

export const MainContent = ({
  rows,
  missingPositions,
  canEdit,
  openCreate
}: {
  rows: TJobFunctionRow[]
  missingPositions: string[]
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Funções">
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {missingPositions.length > 0 && (
            <AddPayrollPositionsButton positions={missingPositions} />
          )}
          <JobFunctionSheet
            defaultValues={{ level: '1' }}
            defaultOpen={openCreate}
          />
        </div>
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      <p className="max-w-prose text-sm text-muted-foreground">
        O cargo na folha de cada funcionário é o que aparece nos documentos
        legais. As funções organizam o trabalho na loja: um funcionário pode
        exercer outras além do cargo na folha, e a de nível mais alto entre as
        ativas é a principal.
      </p>
      {rows.length > 0 ? (
        <JobFunctionsTable rows={rows} canEdit={canEdit} />
      ) : (
        <EmptyList
          title="Nenhuma função cadastrada"
          description={
            canEdit
              ? 'Cadastre as funções da loja ou comece pelos cargos na folha dos funcionários.'
              : undefined
          }
          create={
            canEdit
              ? {
                  label: 'Cadastrar a primeira função',
                  buttonId: CREATE_FUNCTION_BUTTON_ID
                }
              : undefined
          }
        />
      )}
    </_MainContent>
  </>
)
