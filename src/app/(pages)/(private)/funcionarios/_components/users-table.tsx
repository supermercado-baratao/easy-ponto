import Link from 'next/link'

import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getContractTypeLabel } from '@/app/utils/contract-type'
import { getDeviceNames } from '@/app/utils/device-command'
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { STICKY_ACTIONS_CLASS_NAME } from '@/app/utils/table'
import { getStatusLabel } from '@/app/utils/user-status'
import type {
  JobFunction,
  NursingBreakPeriod,
  TShiftAssignmentWithStages,
  TShiftPatternWithVersions,
  UserEmployment,
  UserGroup
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { getUserFunctions } from '@/models/job-function/utils'
import type { TRecordRetention } from '@/models/record-retention/types'
import type { TAssignmentRestBreak } from '@/models/rest-restriction/types'
import { isInEffect } from '@/models/shift-assignment/utils'
import type { TUserWithOrganization } from '@/models/user/types'
import { isInactiveUser, isUntracked } from '@/models/user/utils'
import { getGroupLabel } from '@/models/user-group/utils'

import { DeviceDialog } from './device-dialog/device-dialog'
import { DiscardRecordsButton } from './discard-records-button/discard-records-button'
import { EmploymentsSheet } from './employments-sheet/employments-sheet'
import { NursingBreaksSheet } from './nursing-breaks-sheet/nursing-breaks-sheet'
import { ResetPasswordButton } from './reset-password-button/reset-password-button'
import { ShiftAssignmentsSheet } from './shift-assignments-sheet/shift-assignments-sheet'
import { UserSheet } from './user-sheet/user-sheet'

export const getUserElementId = (id: string): string => `user-${id}`

const EMPTY_VALUE = '—'

const getDevicesText = (devices: TDeviceOption[], ids: string[]): string =>
  devices.length > 1
    ? `No relógio: ${getDeviceNames(devices, ids)}`
    : 'No relógio'

export const UsersTable = ({
  users,
  groups,
  jobFunctions,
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
  canEdit
}: {
  users: TUserWithOrganization[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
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
}) => {
  const namesById = new Map(shiftPatterns.map(({ id, name }) => [id, name]))
  const getAssignments = (userId: string): TShiftAssignmentWithStages[] =>
    assignments.filter((assignment) => assignment.userId === userId)
  const getRestBreaks = (
    userId: string
  ): Record<string, TAssignmentRestBreak[]> =>
    Object.fromEntries(
      getAssignments(userId)
        .filter(({ id }) => restBreaks[id])
        .map(({ id }) => [id, restBreaks[id]])
    )
  const getCurrentShiftPatterns = (userId: string): string =>
    getAssignments(userId)
      .filter((assignment) => isInEffect(assignment, today))
      .map(({ shiftPatternId }) => namesById.get(shiftPatternId))
      .filter(Boolean)
      .join(', ') || EMPTY_VALUE
  const getOtherFunctions = (user: TUserWithOrganization): string =>
    getUserFunctions(user, jobFunctions)
      .filter(({ payroll, active }) => !payroll && active)
      .map(({ name }) => name)
      .join(', ') || EMPTY_VALUE
  const getGroups = (user: TUserWithOrganization): string =>
    user.groupIds
      .map((groupId) => getGroupLabel(groups, groupId))
      .toSorted((a, b) => a.localeCompare(b, 'pt-BR'))
      .join(', ') || EMPTY_VALUE

  return (
    <Table stacked="wide" aria-label="Funcionários">
      <TableHeader>
        <TableRow>
          <TableHead>Nome</TableHead>
          <TableHead>Cargo na folha</TableHead>
          <TableHead>Outras funções</TableHead>
          <TableHead>Grupos</TableHead>
          <TableHead>Departamento</TableHead>
          <TableHead>Admissão</TableHead>
          <TableHead>Contrato</TableHead>
          <TableHead>Escala</TableHead>
          <TableHead>Situação</TableHead>
          {canEdit && (
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.id} id={getUserElementId(user.id)}>
            <TableHead scope="row" className="font-normal">
              <Link
                href={`/registros-de-ponto?${new URLSearchParams({ funcionario: user.id })}`}
                className="underline-offset-4 hover:underline"
              >
                <span className="sr-only">Registros de ponto de </span>
                {user.name}
              </Link>
            </TableHead>
            <TableCell label="Cargo na folha">
              {user.position || EMPTY_VALUE}
              {user.position && !user.payrollPositionActive && (
                <span className="block text-muted-foreground">Não exerce</span>
              )}
            </TableCell>
            <TableCell label="Outras funções">
              {getOtherFunctions(user)}
            </TableCell>
            <TableCell label="Grupos">{getGroups(user)}</TableCell>
            <TableCell label="Departamento">
              {user.department || EMPTY_VALUE}
            </TableCell>
            <TableCell label="Admissão" className="font-mono tabular-nums">
              {user.admissionDate
                ? dayjs(user.admissionDate).format('DD/MM/YYYY')
                : EMPTY_VALUE}
            </TableCell>
            <TableCell label="Contrato">{getContractTypeLabel(user)}</TableCell>
            <TableCell label="Escala">
              {getCurrentShiftPatterns(user.id)}
            </TableCell>
            <TableCell label="Situação">
              {getStatusLabel(user.status)}
              {user.dismissalDate && (
                <span className="block text-muted-foreground">
                  {`Em ${dayjs(user.dismissalDate).format('DD/MM/YYYY')}`}
                  {user.dismissalReason &&
                    ` · ${getDismissalReasonLabel(user.dismissalReason)}`}
                </span>
              )}
              {devices.length > 0 &&
                ((deviceIds[user.id]?.length ?? 0) > 0 ? (
                  <span className="block text-muted-foreground">
                    {getDevicesText(devices, deviceIds[user.id])}
                  </span>
                ) : (
                  !isInactiveUser(user) && (
                    <span className="block">
                      <Badge
                        variant="outline"
                        className="text-amber-700 dark:text-amber-400"
                      >
                        Fora do relógio
                      </Badge>
                    </span>
                  )
                ))}
              {retentions[user.id]?.retentionEndDate && (
                <span className="block text-muted-foreground">
                  {retentions[user.id].discardable
                    ? 'Prazo de guarda encerrado'
                    : `Registros guardados até ${dayjs(retentions[user.id].retentionEndDate).format('DD/MM/YYYY')}`}
                </span>
              )}
            </TableCell>
            {canEdit && (
              <TableCell corner className={STICKY_ACTIONS_CLASS_NAME}>
                <div className="flex justify-end">
                  <ShiftAssignmentsSheet
                    userId={user.id}
                    name={user.name}
                    assignments={getAssignments(user.id)}
                    restBreaks={getRestBreaks(user.id)}
                    shiftPatterns={shiftPatterns}
                    today={today}
                  />
                  {user.sex !== 'male' && !isUntracked(user) && (
                    <NursingBreaksSheet
                      userId={user.id}
                      name={user.name}
                      periods={nursingBreakPeriods
                        .filter(({ userId }) => userId === user.id)
                        .toSorted((a, b) =>
                          b.startDate.localeCompare(a.startDate)
                        )}
                    />
                  )}
                  {(user.dismissalDate ||
                    employments.some(({ userId }) => userId === user.id)) && (
                    <EmploymentsSheet
                      user={user}
                      employments={employments.filter(
                        ({ userId }) => userId === user.id
                      )}
                    />
                  )}
                  {retentions[user.id]?.discardable && (
                    <DiscardRecordsButton
                      id={user.id}
                      name={user.name}
                      retentionEndDate={retentions[user.id].retentionEndDate!}
                    />
                  )}
                  {user.authUserId && (
                    <ResetPasswordButton id={user.id} name={user.name} />
                  )}
                  <DeviceDialog
                    id={user.id}
                    name={user.name}
                    devices={devices}
                    deviceIds={deviceIds[user.id] ?? []}
                    active={!isInactiveUser(user)}
                    commands={deviceCommands[user.id] ?? []}
                  />
                  <UserSheet
                    name={user.name}
                    groups={groups}
                    jobFunctions={jobFunctions}
                    devices={devices}
                    deviceIds={deviceIds[user.id] ?? []}
                    defaultValues={{
                      id: user.id,
                      name: user.name,
                      pis: user.pis ?? '',
                      cpf: user.cpf ?? '',
                      // The device keeps 0 for an employee without a registration
                      registration:
                        user.registration === '0' ? '' : user.registration,
                      status: user.status,
                      sex: user.sex ?? '',
                      contractType: user.contractType,
                      untrackedReason: user.untrackedReason ?? '',
                      contractVariant: user.contractVariant ?? '',
                      contractWeeklyMinutes:
                        user.contractWeeklyMinutes === null
                          ? ''
                          : minutesToTime(user.contractWeeklyMinutes),
                      birthDate: user.birthDate ?? '',
                      paidBreakExempt: String(user.paidBreakExempt),
                      position: user.position ?? '',
                      payrollPositionActive: String(user.payrollPositionActive),
                      groupIds: user.groupIds,
                      jobFunctions: user.jobFunctions,
                      department: user.department ?? '',
                      payrollNumber: user.payrollNumber ?? '',
                      admissionDate: user.admissionDate
                        ? dayjs(user.admissionDate).format('YYYY-MM-DD')
                        : '',
                      dismissalDate: user.dismissalDate ?? '',
                      dismissalReason: user.dismissalReason ?? ''
                    }}
                  />
                </div>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
