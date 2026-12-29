import { isCPF, isPIS } from 'validation-br'
import { z } from 'zod'

import type {
  TInputData,
  TUserInputData,
  User,
  UserEmployment
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { accountModel } from '@/models/account/model'
import {
  buildAuditEvent,
  formatAuditDate,
  type TAuditActor,
  type TAuditSnapshot,
  type TAuditSource
} from '@/models/audit-event/utils'
import {
  buildTerminationEvent,
  hoursBankModel
} from '@/models/hours-bank/model'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { JobFunctionNotFoundError } from '@/models/job-function/errors'
import { findPayrollFunction } from '@/models/job-function/utils'
import { UserGroupNotFoundError } from '@/models/user-group/errors'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { deviceRepository } from '@/repositories/device-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import {
  hoursBankTerminationRepository,
  type TTerminationChanges
} from '@/repositories/hours-bank-termination-repository'
import { jobFunctionRepository } from '@/repositories/job-function-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'
import { userGroupRepository } from '@/repositories/user-group-repository'
import { userRepository } from '@/repositories/user-repository'
import { vacationPlanRepository } from '@/repositories/vacation-plan-repository'

import {
  ReadmissionClosedError,
  ReadmissionDismissedError,
  ReadmissionVacationError,
  UserEmploymentNotFoundError,
  UserNotDismissedError
} from './errors'
import {
  createSchema,
  findManyByCompanyIdSchema,
  readmitSchema,
  undoReadmissionSchema,
  updateEmploymentSchema,
  updateSchema
} from './schema'
import type {
  TUserCreateData,
  TUserEmploymentUpdateData,
  TUserReadmitData,
  TUsersWithOrganization,
  TUserUndoReadmissionParams,
  TUserUpdateData
} from './types'
import {
  DEFAULT_USER_STATUS,
  formatAdmissionDate,
  getContracts,
  getPreviousDismissalDate,
  isUntracked
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const today = (): string => wallClockNow().format(DATE_FORMAT)

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

type TUserOrganization = {
  groups: string[]
  jobFunctions: string[]
}

// Never the device fields (the password, the RFID, ...), only what the editor or the report changes
const toUserSnapshot = (
  user: User,
  organization?: TUserOrganization
): TAuditSnapshot => ({
  name: user.name,
  pis: user.pis,
  cpf: user.cpf,
  registration: user.registration,
  payrollNumber: user.payrollNumber,
  admissionDate: formatAdmissionDate(user),
  position: user.position,
  payrollPositionActive: user.payrollPositionActive,
  department: user.department,
  status: user.status,
  dismissalDate: user.dismissalDate,
  dismissalReason: user.dismissalReason,
  sex: user.sex,
  contractType: user.contractType,
  untrackedReason: user.untrackedReason,
  contractVariant: user.contractVariant,
  contractWeeklyMinutes: user.contractWeeklyMinutes,
  birthDate: user.birthDate,
  paidBreakExempt: user.paidBreakExempt,
  ...organization
})

export const buildUserEvent = ({
  actor,
  before,
  after,
  summary = 'Cadastro',
  source
}: {
  actor: TAuditActor
  before: { user: User; organization?: TUserOrganization }
  after: { user: User; organization?: TUserOrganization }
  summary?: string
  source?: TAuditSource
}): TAuditEventInsert | null =>
  buildAuditEvent({
    actor,
    companyId: after.user.companyId,
    entityType: 'user',
    entityId: after.user.id,
    action: 'update',
    summary,
    before: toUserSnapshot(before.user, before.organization),
    after: toUserSnapshot(after.user, after.organization),
    userId: after.user.id,
    source
  })

const buildTerminationEvents = (
  actor: TAuditActor,
  { removed, saved }: TTerminationChanges
): (TAuditEventInsert | null)[] => [
  ...removed
    .filter(({ endDate }) => endDate !== saved?.endDate)
    .map((before) => buildTerminationEvent({ actor, before })),
  saved &&
    buildTerminationEvent({
      actor,
      before: removed.find(({ endDate }) => endDate === saved.endDate),
      after: saved
    })
]

const toOrganization = (
  {
    groupIds,
    jobFunctions
  }: {
    groupIds: string[]
    jobFunctions: { jobFunctionId: string; active: boolean }[]
  },
  names: { groups: Map<string, string>; jobFunctions: Map<string, string> }
): TUserOrganization => ({
  groups: groupIds
    .map((id) => names.groups.get(id) ?? id)
    .toSorted((a, b) => a.localeCompare(b, 'pt-BR')),
  jobFunctions: jobFunctions
    .map(({ jobFunctionId, active }) => {
      const name = names.jobFunctions.get(jobFunctionId) ?? jobFunctionId
      return active ? name : `${name} (inativa)`
    })
    .toSorted((a, b) => a.localeCompare(b, 'pt-BR'))
})

const toEmploymentSnapshot = (employment: UserEmployment): TAuditSnapshot => ({
  admissionDate: employment.admissionDate,
  dismissalDate: employment.dismissalDate,
  dismissalReason: employment.dismissalReason
})

const buildEmploymentEvent = ({
  actor,
  user,
  before,
  after
}: {
  actor: TAuditActor
  user: User
  before?: UserEmployment
  after?: UserEmployment
}): TAuditEventInsert | null => {
  const employment = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId: user.companyId,
    entityType: 'user-employment',
    entityId: employment.id,
    action: before ? (after ? 'update' : 'remove') : 'create',
    summary: `Contrato anterior, desligado em ${formatAuditDate(employment.dismissalDate)}`,
    before: before && toEmploymentSnapshot(before),
    after: after && toEmploymentSnapshot(after),
    userId: user.id
  })
}

const throwFieldError = (
  path: string,
  message: string,
  input: string | null
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

// A vacation after the dismissal would belong to no contract, so it must be removed first (#182)
const hasVacationsBetween = async (
  userId: string,
  { after, before }: { after: string; before: string | null }
): Promise<boolean> => {
  const vacations = await vacationPlanRepository.findPeriodsByUserIds([userId])
  return vacations.some(
    ({ startDate, endDate }) =>
      endDate > after && (before === null || startDate < before)
  )
}

const groupByUserId = <T extends { userId: string }>(
  rows: T[]
): Map<string, T[]> => {
  const byUser = new Map<string, T[]>()
  for (const row of rows) {
    byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row])
  }
  return byUser
}

// A PIS the synchronization saves has 12 digits, and a valid one is the 11 of the PIS after a zero
const isValidPis = (pis: string): boolean =>
  pis.startsWith('0') && isPIS(pis.slice(1))

// Checked only when they change, since the device may hold documents with wrong check digits
const assertPis = async (
  pis: string | null,
  { saved, others }: { saved: User | null; others: User[] }
): Promise<void> => {
  if (pis === (saved?.pis ?? null)) return
  if (pis !== null) {
    if (!isValidPis(pis)) throwFieldError('pis', 'PIS inválido', pis)
    if (others.some((other) => other.pis === pis)) {
      throwFieldError('pis', 'Outro funcionário já tem esse PIS', pis)
    }
  }
  // An employee who had none, like the ones of a clock that uses the CPF, may get one at any time (#340)
  if (!saved?.pis) return
  const devices = await deviceRepository.findActiveByUserId(saved.id)
  if (devices.length > 0) {
    throwFieldError(
      'pis',
      'Remova o funcionário do relógio antes de mudar o PIS',
      pis
    )
  }
  // The AFD of the device names the employee by the PIS, so another one would make its punches of nobody (#231)
  const hasPunches = await punchRecordRepository.hasAnyByUserId({
    companyId: saved.companyId,
    userId: saved.id
  })
  if (hasPunches) {
    throwFieldError(
      'pis',
      'O PIS de quem já tem batidas não muda, já que elas são desse PIS',
      pis
    )
  }
}

const assertCpf = async (
  cpf: string | null,
  { saved, others }: { saved: User | null; others: User[] }
): Promise<void> => {
  if (cpf === (saved?.cpf ?? null)) return
  if (cpf !== null) {
    if (!isCPF(cpf)) throwFieldError('cpf', 'CPF inválido', cpf)
    if (others.some((other) => other.cpf === cpf)) {
      throwFieldError('cpf', 'Outro funcionário já tem esse CPF', cpf)
    }
  }
  if (!saved?.cpf) return
  // The next synchronization would read the CPF the device has as another employee (#340)
  const devices = await deviceRepository.findActiveByUserId(saved.id)
  if (devices.some(({ identifier }) => identifier === 'cpf')) {
    throwFieldError(
      'cpf',
      'Remova o funcionário do relógio antes de mudar o CPF',
      cpf
    )
  }
}

const assertDeviceFields = async ({
  companyId,
  saved,
  data
}: {
  companyId: string
  saved: User | null
  data: Pick<User, 'pis' | 'cpf'>
}): Promise<void> => {
  if (data.pis === null && data.cpf === null) {
    throwFieldError('cpf', 'Digite o CPF ou o PIS', null)
  }
  const users = await userRepository.findManyByCompanyId(companyId)
  const others = users.filter(({ id }) => id !== saved?.id)
  await assertPis(data.pis, { saved, others })
  await assertCpf(data.cpf, { saved, others })
}

// An employee with a CPF signs in with it, like the ones the synchronization saves
const createAccountIfNeeded = async (user: User): Promise<void> => {
  if (user.cpf && !user.authUserId) {
    await accountModel.createEmployeeAccounts(user.companyId)
  }
}

// The admission no longer waits for the device: the editor registers the employee and sends them to it (#231)
const create = async (
  data: TUserCreateData,
  actor: TAuditActor
): Promise<User> => {
  const validData = createSchema.parse(data)
  await assertDeviceFields({
    companyId: validData.companyId,
    saved: null,
    data: validData
  })
  const user = await userRepository.create(
    {
      ...validData,
      code: '0',
      templatesCount: 0,
      password: '',
      rfid: '0',
      bars: '',
      authUserId: null,
      department: null,
      position: null,
      status: DEFAULT_USER_STATUS
    },
    (user) =>
      buildAuditEvent({
        actor,
        companyId: user.companyId,
        entityType: 'user',
        entityId: user.id,
        action: 'create',
        summary: 'Cadastro',
        after: toUserSnapshot(user),
        userId: user.id
      })
  )
  await createAccountIfNeeded(user)
  return user
}

const createMany = async (data: TUserInputData[]): Promise<void> => {
  await userRepository.createMany(data)
}

const findManyByCompanyId = async (companyId: string): Promise<User[]> =>
  await userRepository.findManyByCompanyId(companyId)

const findManyWithOrganization = async (
  companyId: string
): Promise<TUsersWithOrganization> => {
  const validCompanyId = findManyByCompanyIdSchema.parse(companyId)
  const [users, groups, members, jobFunctions, links] = await Promise.all([
    userRepository.findManyByCompanyId(validCompanyId),
    userGroupRepository.findManyByCompanyId(validCompanyId),
    userGroupRepository.findMembersByCompanyId(validCompanyId),
    jobFunctionRepository.findManyByCompanyId(validCompanyId),
    jobFunctionRepository.findUserFunctionsByCompanyId(validCompanyId)
  ])
  const membersByUser = groupByUserId(members)
  const linksByUser = groupByUserId(links)
  return {
    users: users.map((user) => ({
      ...user,
      groupIds: (membersByUser.get(user.id) ?? []).map(
        ({ groupId }) => groupId
      ),
      jobFunctions: (linksByUser.get(user.id) ?? []).map(
        ({ jobFunctionId, active }) => ({ jobFunctionId, active })
      )
    })),
    groups,
    jobFunctions
  }
}

const findByAuthUserId = async (params: {
  companyId: string
  authUserId: string
}): Promise<User | null> => await userRepository.findUniqueByAuthUserId(params)

const updateMany = async (
  data: (Partial<TInputData<User>> & { id: string })[]
): Promise<void> => {
  await userRepository.updateMany(data)
}

const throwUserNotFound = (id: string, companyId: string): never => {
  throw new NotFoundError({
    message: 'O funcionário não foi encontrado.',
    cause: `User ${id} not found in company ${companyId}`
  })
}

// CLT art. 59, § 3º: dismissing an employee closes their hours bank on the dismissal date (#142), and
// the reason says what happens to the negative balance (#161). The former employees saved from the AFD
// are dismissed without a date, and the ones dismissed before #161 without a reason, so they keep
// having none while the dismissal stays as it was. An employee outside the journey control (CLT art. 62)
// has no hours bank, so they have no termination
const resolveTermination = async ({
  saved,
  employments,
  status,
  dismissalDate,
  dismissalReason,
  untracked
}: {
  saved: User
  employments: UserEmployment[]
  status: string
  dismissalDate: string | null
  dismissalReason: string | null
  untracked: boolean
}): Promise<{
  dismissalDate: string | null
  dismissalReason: string | null
  termination:
    | Awaited<ReturnType<typeof hoursBankModel.prepareTermination>>
    | null
    | undefined
}> => {
  const date = status === 'dismissed' ? dismissalDate : null
  if (
    status === 'dismissed' &&
    date === null &&
    !(saved.status === 'dismissed' && saved.dismissalDate === null)
  ) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: ['dismissalDate'],
        message: 'Informe a data do desligamento',
        input: dismissalDate
      }
    ])
  }
  const reason = date === null ? null : dismissalReason
  const keepsDismissal =
    saved.status === 'dismissed' && saved.dismissalDate === date
  if (
    date !== null &&
    reason === null &&
    !(keepsDismissal && saved.dismissalReason === null)
  ) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: ['dismissalReason'],
        message: 'Selecione o motivo do desligamento',
        input: dismissalReason
      }
    ])
  }
  if (
    date !== null &&
    !keepsDismissal &&
    (await hasVacationsBetween(saved.id, { after: date, before: null }))
  ) {
    throwFieldError(
      'dismissalDate',
      'O funcionário tem férias planejadas depois do desligamento: remova-as em Férias',
      dismissalDate
    )
  }
  // The terminations of the previous contracts were paid with them, so only the current one changes (#182)
  const previousDismissalDate = getPreviousDismissalDate(employments)
  const terminations = await hoursBankTerminationRepository.findManyByUserId(
    saved.id
  )
  const savedTermination = terminations.find(
    ({ endDate }) =>
      previousDismissalDate === null || endDate > previousDismissalDate
  )
  if (untracked) {
    if (savedTermination)
      await hoursBankModel.assertTerminationOpen(savedTermination)
    return {
      dismissalDate: date,
      dismissalReason: reason,
      termination: savedTermination ? null : undefined
    }
  }
  if (
    date !== null &&
    savedTermination?.endDate === date &&
    savedTermination.dismissalReason === reason
  ) {
    return {
      dismissalDate: date,
      dismissalReason: reason,
      termination: undefined
    }
  }
  if (savedTermination)
    await hoursBankModel.assertTerminationOpen(savedTermination)
  if (date === null) {
    return {
      dismissalDate: null,
      dismissalReason: null,
      termination: savedTermination ? null : undefined
    }
  }
  return {
    dismissalDate: date,
    dismissalReason: reason,
    termination: await hoursBankModel.prepareTermination({
      companyId: saved.companyId,
      contract: getContracts(
        { ...saved, dismissalReason: reason },
        employments
      ).at(-1)!,
      dismissalDate: date
    })
  }
}

const update = async (
  data: TUserUpdateData,
  actor: TAuditActor
): Promise<User> => {
  const validData = updateSchema.parse(data)
  const saved = await userRepository.findUniqueById(validData.id)
  if (saved?.companyId !== validData.companyId) {
    return throwUserNotFound(validData.id, validData.companyId)
  }
  const deviceData = {
    name: validData.name ?? saved.name,
    pis: validData.pis === undefined ? saved.pis : validData.pis,
    cpf: validData.cpf === undefined ? saved.cpf : validData.cpf,
    registration: validData.registration ?? saved.registration
  }
  await assertDeviceFields({
    companyId: validData.companyId,
    saved,
    data: deviceData
  })
  const [groups, jobFunctions] = await Promise.all([
    userGroupRepository.findManyByCompanyId(validData.companyId),
    jobFunctionRepository.findManyByCompanyId(validData.companyId)
  ])
  const unknownGroupId = validData.groupIds.find((groupId) =>
    groups.every(({ id }) => id !== groupId)
  )
  if (unknownGroupId) {
    throw new UserGroupNotFoundError(
      `UserGroup ${unknownGroupId} not found in company ${validData.companyId}`
    )
  }
  const unknownFunction = validData.jobFunctions.find(({ jobFunctionId }) =>
    jobFunctions.every(({ id }) => id !== jobFunctionId)
  )
  if (unknownFunction) {
    throw new JobFunctionNotFoundError(
      `JobFunction ${unknownFunction.jobFunctionId} not found in company ${validData.companyId}`
    )
  }
  const payrollFunction = findPayrollFunction(jobFunctions, validData.position)
  const employments = await userEmploymentRepository.findManyByUserId(saved.id)
  const previousDismissalDate = getPreviousDismissalDate(employments)
  const admissionDate = formatAdmissionDate(validData)
  if (
    previousDismissalDate !== null &&
    (admissionDate === null || admissionDate <= previousDismissalDate)
  ) {
    throwFieldError(
      'admissionDate',
      `A admissão deve ser depois do desligamento anterior (${formatDate(previousDismissalDate)})`,
      admissionDate
    )
  }
  const termination = await resolveTermination({
    saved: {
      ...saved,
      admissionDate: validData.admissionDate,
      contractType: validData.contractType,
      contractVariant: validData.contractVariant,
      contractWeeklyMinutes: validData.contractWeeklyMinutes,
      birthDate: validData.birthDate
    },
    employments,
    status: validData.status,
    dismissalDate: validData.dismissalDate,
    dismissalReason: validData.dismissalReason,
    untracked: isUntracked(validData)
  })
  // The payroll position already stands for its function, with its own active flag
  const savedFunctions = validData.jobFunctions.filter(
    ({ jobFunctionId }) => jobFunctionId !== payrollFunction?.id
  )
  const [members, links] = await Promise.all([
    userGroupRepository.findMembersByCompanyId(validData.companyId),
    jobFunctionRepository.findUserFunctionsByCompanyId(validData.companyId)
  ])
  const names = {
    groups: new Map(groups.map(({ id, name }) => [id, name])),
    jobFunctions: new Map(jobFunctions.map(({ id, name }) => [id, name]))
  }
  const before = toOrganization(
    {
      groupIds: members
        .filter(({ userId }) => userId === saved.id)
        .map(({ groupId }) => groupId),
      jobFunctions: links.filter(({ userId }) => userId === saved.id)
    },
    names
  )
  const after = toOrganization(
    { groupIds: validData.groupIds, jobFunctions: savedFunctions },
    names
  )
  const user = await userRepository.update(
    {
      ...validData,
      ...deviceData,
      ...termination,
      previousDismissalDate,
      jobFunctions: savedFunctions
    },
    ({ user, terminations }) => [
      buildUserEvent({
        actor,
        before: { user: saved, organization: before },
        after: { user, organization: after }
      }),
      ...buildTerminationEvents(actor, terminations)
    ]
  )
  if (!user) return throwUserNotFound(validData.id, validData.companyId)
  await createAccountIfNeeded(user)
  return user
}

const findOwnedUser = async (id: string, companyId: string): Promise<User> => {
  const user = await userRepository.findUniqueById(id)
  return user?.companyId === companyId ? user : throwUserNotFound(id, companyId)
}

const findEmployments = async (params: {
  userIds: string[]
}): Promise<UserEmployment[]> =>
  await userEmploymentRepository.findManyByUserIds(params.userIds)

// The current contract becomes a previous one, with its termination, and the new one starts with the bank at zero
const readmit = async (
  data: TUserReadmitData,
  actor: TAuditActor
): Promise<User> => {
  const { id, companyId, admissionDate } = readmitSchema.parse(data)
  const user = await findOwnedUser(id, companyId)
  if (user.status !== 'dismissed' || user.dismissalDate === null) {
    throw new UserNotDismissedError(`User ${id} is not dismissed with a date`)
  }
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (admissionDate <= user.dismissalDate) {
    throwFieldError(
      'admissionDate',
      `A readmissão deve ser depois do desligamento (${formatDate(user.dismissalDate)})`,
      admissionDate
    )
  }
  if (admissionDate > today()) {
    throwFieldError(
      'admissionDate',
      'A data da readmissão não pode ser depois de hoje',
      admissionDate
    )
  }
  if (isInClosedPeriod(admissionDate, lastClosing)) {
    throwFieldError(
      'admissionDate',
      `A data está num período fechado do banco de horas (até ${formatDate(lastClosing!.endDate)})`,
      admissionDate
    )
  }
  const readmitted = await userEmploymentRepository.readmit(
    {
      user,
      employment: {
        admissionDate: formatAdmissionDate(user),
        dismissalDate: user.dismissalDate,
        dismissalReason: user.dismissalReason
      },
      admissionDate: dayjs(admissionDate).toDate()
    },
    ({ user: after, employment }) => [
      buildUserEvent({
        actor,
        before: { user },
        after: { user: after },
        summary: `Readmissão em ${formatAuditDate(admissionDate)}`
      }),
      buildEmploymentEvent({ actor, user: after, after: employment })
    ]
  )
  return readmitted ?? throwUserNotFound(id, companyId)
}

// Only the last readmission is undone, while the current contract has no dismissal or closed period of its own
const undoReadmission = async (
  params: TUserUndoReadmissionParams,
  actor: TAuditActor
): Promise<User> => {
  const { id, companyId } = undoReadmissionSchema.parse(params)
  const user = await findOwnedUser(id, companyId)
  const employments = await userEmploymentRepository.findManyByUserId(user.id)
  const employment = employments.at(-1)
  if (!employment) {
    throw new UserEmploymentNotFoundError(`User ${id} has no readmission`)
  }
  if (user.status === 'dismissed') {
    throw new ReadmissionDismissedError(
      `User ${id} was dismissed after the readmission`
    )
  }
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const admissionDate = formatAdmissionDate(user)
  if (
    lastClosing &&
    admissionDate !== null &&
    lastClosing.endDate >= admissionDate
  ) {
    throw new ReadmissionClosedError(
      `The closing ${lastClosing.id} holds the readmission of user ${id}`
    )
  }
  if (
    await hasVacationsBetween(user.id, {
      after: employment.dismissalDate,
      before: null
    })
  ) {
    throw new ReadmissionVacationError(
      `User ${id} has vacations after ${employment.dismissalDate}`
    )
  }
  const restored = await userEmploymentRepository.undoReadmission(
    { user, employment },
    (after) => [
      buildUserEvent({
        actor,
        before: { user },
        after: { user: after },
        summary: 'Readmissão desfeita'
      }),
      buildEmploymentEvent({ actor, user: after, before: employment })
    ]
  )
  return restored ?? throwUserNotFound(id, companyId)
}

// A previous contract keeps its termination, recalculated while it is open (#182)
const updateEmployment = async (
  data: TUserEmploymentUpdateData,
  actor: TAuditActor
): Promise<UserEmployment> => {
  const { id, userId, companyId, ...validData } =
    updateEmploymentSchema.parse(data)
  const user = await findOwnedUser(userId, companyId)
  const employments = await userEmploymentRepository.findManyByUserId(userId)
  const index = employments.findIndex((employment) => employment.id === id)
  if (index === -1) {
    throw new UserEmploymentNotFoundError(
      `UserEmployment ${id} not found for user ${userId}`
    )
  }
  const saved = employments[index]
  const previous = employments[index - 1]
  const nextAdmission =
    employments[index + 1]?.admissionDate ?? formatAdmissionDate(user)
  if (
    previous &&
    (validData.admissionDate === null ||
      validData.admissionDate <= previous.dismissalDate)
  ) {
    throwFieldError(
      'admissionDate',
      `A admissão deve ser depois do desligamento anterior (${formatDate(previous.dismissalDate)})`,
      validData.admissionDate
    )
  }
  if (nextAdmission !== null && validData.dismissalDate >= nextAdmission) {
    throwFieldError(
      'dismissalDate',
      `O desligamento deve ser antes da readmissão (${formatDate(nextAdmission)})`,
      validData.dismissalDate
    )
  }
  const changesDismissal =
    validData.dismissalDate !== saved.dismissalDate ||
    validData.dismissalReason !== saved.dismissalReason
  if (
    validData.dismissalReason === null &&
    (validData.dismissalDate !== saved.dismissalDate ||
      saved.dismissalReason !== null)
  ) {
    throwFieldError(
      'dismissalReason',
      'Selecione o motivo do desligamento',
      validData.dismissalReason
    )
  }
  if (
    validData.dismissalDate < saved.dismissalDate &&
    (await hasVacationsBetween(userId, {
      after: validData.dismissalDate,
      before: nextAdmission
    }))
  ) {
    throwFieldError(
      'dismissalDate',
      'O funcionário tem férias planejadas depois do desligamento: remova-as em Férias',
      validData.dismissalDate
    )
  }

  const terminations =
    await hoursBankTerminationRepository.findManyByUserId(userId)
  const savedTermination = terminations.find(
    ({ endDate }) => endDate === saved.dismissalDate
  )
  const savedOpen =
    !savedTermination ||
    !isInClosedPeriod(
      savedTermination.endDate,
      await hoursBankClosingRepository.findLast(companyId)
    )
  if (changesDismissal && savedTermination) {
    await hoursBankModel.assertTerminationOpen(savedTermination)
  }
  const contract = getContracts(
    user,
    employments.with(index, { ...saved, ...validData })
  )[index]
  const getTermination = async (): Promise<
    | Awaited<ReturnType<typeof hoursBankModel.prepareTermination>>
    | null
    | undefined
  > => {
    if (isUntracked(user)) return savedTermination ? null : undefined
    if (!changesDismissal && (!savedTermination || !savedOpen)) return undefined
    return await hoursBankModel.prepareTermination({
      companyId,
      contract,
      dismissalDate: validData.dismissalDate
    })
  }
  const employment = await userEmploymentRepository.update(
    { saved, data: validData, termination: await getTermination() },
    ({ employment, terminations }) => [
      buildEmploymentEvent({ actor, user, before: saved, after: employment }),
      ...buildTerminationEvents(actor, terminations)
    ]
  )
  if (!employment) {
    throw new UserEmploymentNotFoundError(
      `UserEmployment ${id} not found for user ${userId}`
    )
  }
  return employment
}

export const userModel = {
  create,
  createMany,
  findEmployments,
  readmit,
  undoReadmission,
  updateEmployment,
  findByAuthUserId,
  findManyByCompanyId,
  findManyWithOrganization,
  update,
  updateMany
}
