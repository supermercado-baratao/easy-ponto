import type {
  JobFunction,
  User,
  UserEmployment,
  UserGroup
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  findFunctionByName,
  getActiveFunctionIds,
  type TUserFunctionsSource
} from '@/models/job-function/utils'
import { findGroupByName, getDescendantIds } from '@/models/user-group/utils'

export const USER_STATUSES = [
  'registered',
  'probation',
  'on-leave',
  'dismissed'
] as const

export type TUserStatus = (typeof USER_STATUSES)[number]

// Only the women's Sunday rest interval depends on it (CLT, art. 386), so it is optional
export const USER_SEXES = ['female', 'male'] as const

export type TUserSex = (typeof USER_SEXES)[number]

// The agreements usually treat the negative hours bank balance by why the contract ended (#161), and
// `mutual-agreement` is the one of CLT, art. 484-A
export const DISMISSAL_REASONS = [
  'without-cause',
  'resignation',
  'with-cause',
  'mutual-agreement',
  'fixed-term-end'
] as const

export type TDismissalReason = (typeof DISMISSAL_REASONS)[number]

// Each type has limits of its own (src/models/contract-limit/utils.ts). An intern isn't an employee (Lei 11.788/2008) but usually punches
export const CONTRACT_TYPES = [
  'full-time',
  'part-time',
  'apprentice',
  'intern',
  'untracked'
] as const

export type TContractType = (typeof CONTRACT_TYPES)[number]

export const DEFAULT_CONTRACT_TYPE: TContractType = 'full-time'

// The incisos of CLT art. 62: external work, management and telework by production or task
export const UNTRACKED_REASONS = ['external', 'management', 'telework'] as const

export type TUntrackedReason = (typeof UNTRACKED_REASONS)[number]

// CLT art. 62 leaves the employee out of the chapter on the duration of work, the night work included
// (art. 73), so their punches are kept but no journey, hours bank or pending item is calculated for them
export const isUntracked = ({
  contractType
}: Pick<User, 'contractType'>): boolean => contractType === 'untracked'

// What sets the limits of each type (#163):
// - part-time (CLT art. 58-A): up to 30 hours a week without overtime, or up to 26 with 6 of overtime
// - apprentice (art. 432): 6 hours a day, or 8 after elementary school, counting the theoretical lessons
// - intern (Lei 11.788/2008, art. 10): 4 hours a day and 20 a week, 6 and 30, or 40 a week
export const CONTRACT_VARIANTS = {
  'part-time': ['without-overtime', 'with-overtime'],
  apprentice: ['six-hours', 'eight-hours'],
  intern: ['twenty-hours', 'thirty-hours', 'forty-hours']
} as const satisfies Partial<Record<TContractType, readonly string[]>>

export type TContractVariant =
  (typeof CONTRACT_VARIANTS)[keyof typeof CONTRACT_VARIANTS][number]

export const getContractVariants = (
  contractType: string | undefined
): readonly TContractVariant[] =>
  Object.entries(CONTRACT_VARIANTS).find(
    ([type]) => type === contractType
  )?.[1] ?? []

export const MAX_PART_TIME_MINUTES: Record<
  (typeof CONTRACT_VARIANTS)['part-time'][number],
  number
> = {
  'without-overtime': 30 * 60,
  'with-overtime': 26 * 60
}

export const DEFAULT_USER_STATUS: TUserStatus = 'registered'

export const INACTIVE_USER_STATUSES: readonly TUserStatus[] = ['dismissed']

// The name field of the employee record (type 5) of the AFD
export const DEVICE_USER_NAME_MAX_LENGTH = 52

// The device keeps the registration as a 64-bit integer, which JSON carries exactly up to 15 digits
export const DEVICE_REGISTRATION_MAX_LENGTH = 15

export const isInactiveUser = ({ status }: Pick<User, 'status'>): boolean =>
  INACTIVE_USER_STATUSES.includes(status as TUserStatus)

// A former employee may have no employee record in the AFD (#30), so the name says so and the pending items point it out
export const getPlaceholderName = ({
  pis,
  cpf
}: Pick<User, 'pis' | 'cpf'>): string =>
  pis ? `Sem nome · PIS ${pis}` : `Sem nome · CPF ${cpf}`

export const hasPlaceholderName = ({
  name,
  ...documents
}: Pick<User, 'name' | 'pis' | 'cpf'>): boolean =>
  name === getPlaceholderName(documents)

export type TUserFilters = {
  name?: string
  position?: string
  status?: TUserStatus | 'all'
  contractType?: TContractType
}

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()

export const filterUsers = <
  T extends Pick<User, 'name' | 'position' | 'status' | 'contractType'>
>(
  users: T[],
  { name, position, status, contractType }: TUserFilters
): T[] => {
  const normalizedName = name ? normalize(name) : ''
  return users.filter(
    (user) =>
      normalize(user.name).includes(normalizedName) &&
      (!position || user.position === position) &&
      (!contractType || user.contractType === contractType) &&
      (status === 'all' ||
        (status ? user.status === status : !isInactiveUser(user)))
  )
}

export const getPositions = (users: Pick<User, 'position'>[]): string[] =>
  [
    ...new Set(
      users.flatMap(({ position }) => (position?.trim() ? [position] : []))
    )
  ].toSorted((a, b) => a.localeCompare(b, 'pt-BR'))

export type TOrganizationFilters = {
  groupId?: string
  jobFunctionId?: string
}

type TOrganization = {
  groups: Pick<UserGroup, 'id' | 'name' | 'parentId'>[]
  jobFunctions: Pick<JobFunction, 'id' | 'name' | 'level'>[]
}

// The URL names the group and the function, so a link stays readable; both names are unique per company
export const resolveOrganizationFilters = (
  { groups, jobFunctions }: TOrganization,
  { group, jobFunction }: { group?: string; jobFunction?: string }
): TOrganizationFilters & {
  group: string | null
  jobFunction: string | null
} => {
  const matchedGroup = group?.trim()
    ? findGroupByName(groups, group.trim())
    : undefined
  const matchedFunction = jobFunction?.trim()
    ? findFunctionByName(jobFunctions, jobFunction.trim())
    : undefined
  return {
    groupId: matchedGroup?.id,
    jobFunctionId: matchedFunction?.id,
    group: matchedGroup?.name ?? null,
    jobFunction: matchedFunction?.name ?? null
  }
}

// Filtering by a group includes the employees of the groups inside it (a sector and its sections)
export const filterUsersByOrganization = <
  T extends TUserFunctionsSource & { groupIds: string[] }
>(
  users: T[],
  { groupId, jobFunctionId }: TOrganizationFilters,
  { groups, jobFunctions }: TOrganization
): T[] => {
  const groupIds = groupId
    ? new Set([groupId, ...getDescendantIds(groups, groupId)])
    : null
  return users.filter(
    (user) =>
      (!groupIds || user.groupIds.some((id) => groupIds.has(id))) &&
      (!jobFunctionId ||
        getActiveFunctionIds(user, jobFunctions).has(jobFunctionId))
  )
}

export type TEmploymentDates = Pick<
  UserEmployment,
  'admissionDate' | 'dismissalDate'
>

export type TEmploymentPeriod = Pick<
  UserEmployment,
  'admissionDate' | 'dismissalDate' | 'dismissalReason'
>

// CLT art. 133, I: a readmission within 60 days of leaving continues the acquisition period of the vacation
export const READMISSION_DAYS = 60

const DATE_FORMAT = 'YYYY-MM-DD'

// The links may outlast the contract, and a day out of it is never worked by the schedule (#167), the days
// between two contracts included (#182)
export const isUnderContract = (
  {
    admissionDate,
    dismissalDate
  }: Pick<User, 'admissionDate' | 'dismissalDate'>,
  employments: TEmploymentDates[],
  date: string
): boolean =>
  employments.some(
    (employment) =>
      (!employment.admissionDate || employment.admissionDate <= date) &&
      date <= employment.dismissalDate
  ) ||
  ((!admissionDate || dayjs(admissionDate).format(DATE_FORMAT) <= date) &&
    (!dismissalDate || date <= dismissalDate))

export const formatAdmissionDate = ({
  admissionDate
}: Pick<User, 'admissionDate'>): string | null =>
  admissionDate ? dayjs(admissionDate).format(DATE_FORMAT) : null

export const isWithinReadmissionDays = (
  dismissalDate: string,
  admissionDate: string
): boolean =>
  admissionDate <=
  dayjs(dismissalDate).add(READMISSION_DAYS, 'day').format(DATE_FORMAT)

export const getPreviousDismissalDate = (
  employments: Pick<UserEmployment, 'dismissalDate'>[]
): string | null =>
  employments
    .map(({ dismissalDate }) => dismissalDate)
    .toSorted((a, b) => a.localeCompare(b))
    .at(-1) ?? null

export type TContract = {
  // The employee as they were in the contract
  user: User
  // The admission of a contract after another one, which its hours bank starts on (#182)
  start: string | null
}

// The employee's contracts, the oldest first: the previous ones and the current one
export const getContracts = (
  user: User,
  employments: TEmploymentPeriod[]
): TContract[] => {
  const previous = employments
    .toSorted((a, b) => a.dismissalDate.localeCompare(b.dismissalDate))
    .map((employment) => ({
      ...user,
      status: 'dismissed',
      admissionDate: employment.admissionDate
        ? dayjs(employment.admissionDate).toDate()
        : null,
      dismissalDate: employment.dismissalDate,
      dismissalReason: employment.dismissalReason
    }))
  return [...previous, user].map((contract, index) => ({
    user: contract,
    start: index === 0 ? null : formatAdmissionDate(contract)
  }))
}

// The contract a termination closed: the first one still in effect on its date
export const findTerminationContract = (
  contracts: TContract[],
  endDate: string
): TContract =>
  contracts.find(
    ({ user }) => user.dismissalDate === null || user.dismissalDate >= endDate
  ) ?? contracts.at(-1)!
