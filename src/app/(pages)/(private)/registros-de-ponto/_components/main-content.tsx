import { BulkJustificationSheet } from '@/app/components/blocks/bulk-justification/bulk-justification-sheet'
import { DayActionsMenu } from '@/app/components/blocks/day-actions/day-actions-menu'
import { JustificationProvider } from '@/app/components/blocks/day-actions/justification/justification-provider'
import { DayPunchesButton } from '@/app/components/blocks/day-actions/punch-record/day-punches-button'
import type { TPunchReasonOption } from '@/app/components/blocks/day-actions/punch-record/types'
import {
  getBreakAction,
  getExceptionAction,
  getRestBalanceOfDay,
  getSalaryAction,
  getScheduleAction
} from '@/app/components/blocks/day-actions/utils'
import { Header } from '@/app/components/blocks/header'
import { PunchRecordsTable } from '@/app/components/blocks/punch-records-table'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import type { TSheetUser } from '@/app/utils/sheet-users'
import type {
  JobFunction,
  JustificationType,
  TJustificationWithType,
  User,
  UserGroup
} from '@/infra/database/types'
import type { TRestBalance } from '@/models/absence/utils'
import type { TRestSwapAdjustment } from '@/models/employee-request/types'
import type { TAlertLimits, TJourneyDay } from '@/models/journey/types'
import type {
  TPunchRecordHistoryEvent,
  TPunchRecordPeriod
} from '@/models/punch-record/types'

import { PeriodFilter } from './period-filter/period-filter'
import { SynchronizationButton } from './synchronization-button/synchronization-button'
import {
  SynchronizationStatus,
  type TDeviceSynchronization
} from './synchronization-status'
import { UnscheduledDays } from './unscheduled-days'
import { UserHeader } from './user-header/user-header'

export const MainContent = ({
  synchronizations,
  users,
  user,
  period,
  days,
  justifications,
  justificationTypes,
  punchReasons,
  overtimePercentages,
  alertLimits,
  restBalances,
  restSwaps,
  punchHistory,
  bulkJustification,
  canEdit
}: {
  synchronizations: TDeviceSynchronization[]
  users: User[]
  user: User | null
  period: TPunchRecordPeriod
  days: TJourneyDay[]
  justifications: TJustificationWithType[]
  justificationTypes: JustificationType[]
  punchReasons: TPunchReasonOption[]
  overtimePercentages: number[]
  alertLimits: TAlertLimits | null
  restBalances: TRestBalance[]
  restSwaps: TRestSwapAdjustment[]
  punchHistory: Record<string, TPunchRecordHistoryEvent[]>
  bulkJustification: {
    users: TSheetUser[]
    positions: string[]
    groups: UserGroup[]
    jobFunctions: JobFunction[]
  } | null
  canEdit: boolean
}) => (
  <>
    <Header title="Registros de Ponto">
      <div className="flex flex-wrap gap-2">
        {bulkJustification && bulkJustification.users.length > 0 && (
          <BulkJustificationSheet
            {...bulkJustification}
            types={justificationTypes}
          />
        )}
        {canEdit && synchronizations.length > 0 && (
          <SynchronizationButton
            devices={synchronizations.map(({ device: { id, name } }) => ({
              id,
              name
            }))}
          />
        )}
      </div>
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {synchronizations.length > 0 && (
        <SynchronizationStatus
          synchronizations={synchronizations}
          canEdit={canEdit}
        />
      )}
      {user ? (
        <>
          <UserHeader users={users} user={user} period={period} />
          <PeriodFilter userId={user.id} period={period} />
          <UnscheduledDays days={days} canEdit={canEdit} />
          <JustificationProvider types={justificationTypes}>
            <PunchRecordsTable
              days={days}
              justifications={justifications}
              overtimePercentages={overtimePercentages}
              alertLimits={alertLimits ?? undefined}
              renderPunches={
                canEdit
                  ? (
                      { date, punchRecords, disregardedRecords },
                      children,
                      label
                    ) => (
                      <DayPunchesButton
                        userId={user.id}
                        userName={user.name}
                        date={date}
                        punchRecords={[...punchRecords, ...disregardedRecords]}
                        punchReasons={punchReasons}
                        punchHistory={punchHistory[date] ?? []}
                        label={label}
                      >
                        {children}
                      </DayPunchesButton>
                    )
                  : undefined
              }
              renderActions={
                canEdit
                  ? (
                      { date, journey, punchRecords, disregardedRecords },
                      dayJustifications
                    ) => (
                      <DayActionsMenu
                        userId={user.id}
                        userName={user.name}
                        date={date}
                        justifications={dayJustifications}
                        punchRecords={[...punchRecords, ...disregardedRecords]}
                        punchReasons={punchReasons}
                        punchHistory={punchHistory[date] ?? []}
                        breakAction={getBreakAction(journey)}
                        exceptionAction={getExceptionAction(journey)}
                        salaryAction={getSalaryAction(journey)}
                        scheduleAction={getScheduleAction(journey)}
                        restBalance={getRestBalanceOfDay(
                          restBalances,
                          date,
                          journey
                        )}
                        restSwap={
                          restSwaps.find((swap) => swap.date === date) ?? null
                        }
                      />
                    )
                  : undefined
              }
            />
          </JustificationProvider>
        </>
      ) : (
        <div>
          <Typography component="p" variant="h6">
            Nenhum funcionário encontrado
          </Typography>
          {canEdit && (
            <Typography component="p" variant="base">
              Cadastre ou importe funcionários do dispositivo para começar
            </Typography>
          )}
        </div>
      )}
    </_MainContent>
  </>
)
