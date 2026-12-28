import type { TInputData, TUserInputData, User } from '@/infra/database/types'
import type { TDeviceUser } from '@/models/device/types'
import { DEFAULT_USER_STATUS } from '@/models/user/utils'

type TDeviceUserFields = Omit<
  TInputData<User>,
  | 'authUserId'
  | 'admissionDate'
  | 'department'
  | 'payrollNumber'
  | 'position'
  | 'payrollPositionActive'
  | 'status'
  | 'sex'
  | 'dismissalDate'
  | 'dismissalReason'
  | 'contractType'
  | 'untrackedReason'
  | 'contractVariant'
  | 'contractWeeklyMinutes'
  | 'birthDate'
  | 'paidBreakExempt'
  | 'onDevice'
>

export const mapDeviceUserToUserFields = (
  deviceUser: TDeviceUser,
  companyId: string
): TDeviceUserFields => ({ ...deviceUser, companyId })

export const mapDeviceUserToUser = (
  deviceUsers: TDeviceUser[],
  companyId: string
): TUserInputData[] =>
  deviceUsers.map((deviceUser): TUserInputData => ({
    ...mapDeviceUserToUserFields(deviceUser, companyId),
    authUserId: null,
    admissionDate: null,
    department: null,
    payrollNumber: null,
    position: null,
    status: DEFAULT_USER_STATUS,
    onDevice: true
  }))

export const matchDeviceUsers = <T extends Pick<User, 'pis' | 'cpf'>>(
  deviceUsers: TDeviceUser[],
  users: T[]
): {
  matched: { user: T; deviceUser: TDeviceUser }[]
  unmatched: TDeviceUser[]
} => {
  const matched: { user: T; deviceUser: TDeviceUser }[] = []
  const unmatched: TDeviceUser[] = []
  for (const deviceUser of deviceUsers) {
    const { pis, cpf } = deviceUser
    const user =
      users.find((user) => pis !== null && user.pis === pis) ??
      // Two PIS are two registrations, even with the same CPF
      users.find(
        (user) =>
          cpf !== null &&
          user.cpf === cpf &&
          (pis === null || user.pis === null)
      )
    if (user) matched.push({ user, deviceUser })
    else unmatched.push(deviceUser)
  }
  return { matched, unmatched }
}
