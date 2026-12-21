import { EmptyList } from '@/app/components/blocks/empty-list'
import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import type { TRotationMonth } from '@/models/shift-assignment/types'

import type { TLinkableEmployees } from './link-employees-sheet/types'
import { ShiftPatternSection } from './shift-pattern-section'
import { ShiftPatternSheet } from './shift-pattern-sheet/shift-pattern-sheet'
import { CREATE_SHIFT_PATTERN_BUTTON_ID } from './utils'

export const MainContent = ({
  shiftPatterns,
  userCounts,
  rotations,
  employees,
  today,
  canEdit,
  openCreate
}: {
  shiftPatterns: TShiftPatternWithVersions[]
  userCounts: Record<string, number>
  rotations: Record<string, TRotationMonth[]>
  employees: TLinkableEmployees
  today: string
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Escalas">
      {canEdit && (
        <ShiftPatternSheet
          mode="create"
          description="A escala repete uma semana (ou um ciclo de dias) de trabalho e de folga."
          defaultValues={{ startDate: today, kind: 'weekly' }}
          defaultOpen={openCreate}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {shiftPatterns.length > 0 ? (
        shiftPatterns.map((shiftPattern) => (
          <ShiftPatternSection
            key={shiftPattern.id}
            shiftPattern={shiftPattern}
            userCount={userCounts[shiftPattern.id] ?? 0}
            rotation={rotations[shiftPattern.id] ?? []}
            employees={employees}
            today={today}
            canEdit={canEdit}
          />
        ))
      ) : (
        <EmptyList
          title="Nenhuma escala cadastrada"
          description={
            canEdit
              ? 'A escala diz os dias e os horários de trabalho e de folga dos funcionários ligados a ela.'
              : undefined
          }
          create={
            canEdit
              ? {
                  label: 'Cadastrar a primeira escala',
                  buttonId: CREATE_SHIFT_PATTERN_BUTTON_ID
                }
              : undefined
          }
        />
      )}
    </_MainContent>
  </>
)
