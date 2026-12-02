import { z } from 'zod'

import type { TInputData, TUserInputData, User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { hoursBankModel } from '@/models/hours-bank/model'
import { JobFunctionNotFoundError } from '@/models/job-function/errors'
import { findPayrollFunction } from '@/models/job-function/utils'
import { UserGroupNotFoundError } from '@/models/user-group/errors'
import { hoursBankTerminationRepository } from '@/repositories/hours-bank-termination-repository'
import { jobFunctionRepository } from '@/repositories/job-function-repository'
import { userGroupRepository } from '@/repositories/user-group-repository'
import { userRepository } from '@/repositories/user-repository'

import { findManyByCompanyIdSchema, updateSchema } from './schema'
import type { TUsersWithOrganization, TUserUpdateData } from './types'
import { isUntracked } from './utils'

const groupByUserId = <T extends { userId: string }>(
  rows: T[]
): Map<string, T[]> => {
  const byUser = new Map<string, T[]>()
  for (const row of rows) {
    byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row])
  }
  return byUser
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
  status,
  dismissalDate,
  dismissalReason,
  untracked
}: {
  saved: User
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
  const savedTermination =
    await hoursBankTerminationRepository.findUniqueByUserId(saved.id)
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
      user: { ...saved, dismissalReason: reason },
      dismissalDate: date
    })
  }
}

const update = async (data: TUserUpdateData): Promise<User> => {
  const validData = updateSchema.parse(data)
  const saved = await userRepository.findUniqueById(validData.id)
  if (saved?.companyId !== validData.companyId) {
    return throwUserNotFound(validData.id, validData.companyId)
  }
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
  const termination = await resolveTermination({
    saved: {
      ...saved,
      admissionDate: validData.admissionDate,
      contractType: validData.contractType,
      contractVariant: validData.contractVariant,
      contractWeeklyMinutes: validData.contractWeeklyMinutes,
      birthDate: validData.birthDate
    },
    status: validData.status,
    dismissalDate: validData.dismissalDate,
    dismissalReason: validData.dismissalReason,
    untracked: isUntracked(validData)
  })
  const user = await userRepository.update({
    ...validData,
    ...termination,
    // The payroll position already stands for its function, with its own active flag
    jobFunctions: validData.jobFunctions.filter(
      ({ jobFunctionId }) => jobFunctionId !== payrollFunction?.id
    )
  })
  return user ?? throwUserNotFound(validData.id, validData.companyId)
}

export const userModel = {
  createMany,
  findByAuthUserId,
  findManyByCompanyId,
  findManyWithOrganization,
  update,
  updateMany
}
