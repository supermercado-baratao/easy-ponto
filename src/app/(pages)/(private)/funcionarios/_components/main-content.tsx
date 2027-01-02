import Link from 'next/link'

import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { Header } from '@/app/components/blocks/header'
import { PrintButton } from '@/app/components/blocks/print-button'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { Select } from '@/app/components/ui/custom/form'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import type {
  JobFunction,
  NursingBreakPeriod,
  TShiftAssignmentWithStages,
  TShiftPatternWithVersions,
  UserEmployment,
  UserGroup
} from '@/infra/database/types'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import type { TEmployeeListRow } from '@/models/employee-list/types'
import type { TRecordRetention } from '@/models/record-retention/types'
import type { TAssignmentRestBreak } from '@/models/rest-restriction/types'
import type { TUserWithOrganization } from '@/models/user/types'

import type { TUsersPageFilters } from '../data'
import { CreateUserSheet } from './create-user-sheet/create-user-sheet'
import { EmployeeListPrint } from './employee-list-print'
import { SpreadsheetButton } from './spreadsheet-button/spreadsheet-button'
import { UsersTable } from './users-table'

export const MainContent = ({
  users,
  employeeList,
  total,
  positions,
  groups,
  jobFunctions,
  filters,
  shiftPatterns,
  assignments,
  restBreaks,
  nursingBreakPeriods,
  employments,
  retentions,
  deviceCommands,
  devices,
  deviceIds,
  today,
  canEdit,
  openCreate
}: {
  users: TUserWithOrganization[]
  employeeList: TEmployeeListRow[]
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TUsersPageFilters
  shiftPatterns: TShiftPatternWithVersions[]
  assignments: TShiftAssignmentWithStages[]
  restBreaks: Record<string, TAssignmentRestBreak[]>
  nursingBreakPeriods: NursingBreakPeriod[]
  employments: UserEmployment[]
  retentions: Record<string, TRecordRetention>
  deviceCommands: Record<string, TDeviceCommandSummary[]>
  devices: TDeviceOption[]
  deviceIds: Record<string, string[]>
  today: string
  canEdit: boolean
  openCreate: boolean
}) => (
  <>
    <Header title="Funcionários">
      {(users.length > 0 || canEdit) && (
        <div className="flex flex-wrap gap-2 print:hidden">
          {canEdit && <CreateUserSheet defaultOpen={openCreate} />}
          {users.length > 0 && (
            <>
              <SpreadsheetButton filters={filters} />
              <PrintButton iconOnlyOnPhones />
            </>
          )}
        </div>
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {total > 0 ? (
        <>
          <div className="print:hidden">
            <UsersFilter
              path="/funcionarios"
              positions={positions}
              groups={groups}
              jobFunctions={jobFunctions}
              filters={filters}
            >
              {shiftPatterns.length > 0 && (
                <Select
                  id="escala"
                  name="escala"
                  label="Escala"
                  placeholder="Escala"
                  options={[
                    { value: null, label: 'Todas' },
                    ...shiftPatterns.map(({ id, name }) => ({
                      value: id,
                      label: name
                    }))
                  ]}
                  defaultValue={filters.shiftPattern}
                  className="w-full sm:w-56"
                />
              )}
            </UsersFilter>
          </div>
          {users.length > 0 ? (
            <>
              <EmployeeListPrint rows={employeeList} />
              <div className="print:hidden">
                <UsersTable
                  users={users}
                  groups={groups}
                  jobFunctions={jobFunctions}
                  shiftPatterns={shiftPatterns}
                  assignments={assignments}
                  restBreaks={restBreaks}
                  nursingBreakPeriods={nursingBreakPeriods}
                  employments={employments}
                  retentions={retentions}
                  deviceCommands={deviceCommands}
                  devices={devices}
                  deviceIds={deviceIds}
                  today={today}
                  canEdit={canEdit}
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum funcionário encontrado com esses filtros
            </p>
          )}
        </>
      ) : (
        <div>
          <Typography component="p" variant="h6">
            Nenhum funcionário encontrado
          </Typography>
          {canEdit && (
            <Typography component="p" variant="base">
              Cadastre um funcionário no botão Cadastrar funcionário ou importe
              os funcionários do relógio em{' '}
              <Link
                href="/registros-de-ponto"
                className="underline underline-offset-4"
              >
                Registros de Ponto
              </Link>
            </Typography>
          )}
        </div>
      )}
    </_MainContent>
  </>
)
