import { randomUUID } from 'node:crypto'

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
>

export const mapDeviceUserToUserFields = (
  deviceUser: TDeviceUser,
  companyId: string
): TDeviceUserFields => ({ ...deviceUser, companyId })

// Someone on several devices would take the name and the registration of each one in turn, so Easy Ponto keeps its
// own and only fills in the document it lacks (#346)
export const mapMatchedUserFields = (
  user: Pick<User, 'id' | 'pis' | 'cpf' | 'companyId'>,
  deviceUser: TDeviceUser,
  { isOnOtherDevice }: { isOnOtherDevice: boolean }
): Partial<TDeviceUserFields> & { id: string } =>
  isOnOtherDevice
    ? {
        id: user.id,
        pis: user.pis ?? deviceUser.pis,
        cpf: user.cpf ?? deviceUser.cpf
      }
    : {
        ...mapDeviceUserToUserFields(deviceUser, user.companyId),
        id: user.id,
        pis: deviceUser.pis ?? user.pis,
        cpf: deviceUser.cpf ?? user.cpf
      }

export const mapDeviceUserToUser = (
  deviceUsers: TDeviceUser[],
  companyId: string
): (TUserInputData & Pick<User, 'id'>)[] =>
  deviceUsers.map((deviceUser) => ({
    id: randomUUID(),
    ...mapDeviceUserToUserFields(deviceUser, companyId),
    authUserId: null,
    admissionDate: null,
    department: null,
    payrollNumber: null,
    position: null,
    status: DEFAULT_USER_STATUS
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
