import { hashPassword } from 'better-auth/crypto'
import { z } from 'zod'

import type { TMemberWithUser } from '@/infra/database/types'
import { ValidationError } from '@/infra/errors'
import { ADMIN_ROLE, OWNER_ROLE } from '@/models/account/utils'
import {
  buildAuditEvent,
  type TAuditAction,
  type TAuditActor
} from '@/models/audit-event/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { memberRepository } from '@/repositories/member-repository'

import { addSchema, changeRoleSchema, memberActionSchema } from './schema'
import type {
  TMember,
  TMemberActionData,
  TMemberActor,
  TMemberAddData,
  TMemberChangeRoleData
} from './types'
import {
  canManageMember,
  canTransferOwnership,
  getAssignableRoles,
  isMemberRole
} from './utils'

const toMember = ({ id, userId, role, user }: TMemberWithUser): TMember => ({
  id,
  userId,
  role,
  name: user.name,
  email: user.email
})

// The member's account is not an employee, so the event names no `userId`
const buildMemberEvent = ({
  actor,
  companyId,
  action,
  member,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  action: TAuditAction
  member: Pick<TMember, 'id' | 'name' | 'email'>
  before?: { role: string }
  after?: { role: string }
}): TAuditEventInsert | null =>
  buildAuditEvent({
    actor,
    companyId,
    entityType: 'member',
    entityId: member.id,
    action,
    summary: `${member.name} (${member.email})`,
    before: before && { role: before.role },
    after: after && { role: after.role }
  })

const findManyByCompanyId = async (companyId: string): Promise<TMember[]> => {
  const members = await memberRepository.findManyByCompanyId(companyId)
  return members
    .filter(({ role }) => isMemberRole(role))
    .map((member) => toMember(member))
}

const findManageable = async ({
  id,
  companyId,
  actor,
  canManage
}: {
  id: string
  companyId: string
  actor: TMemberActor
  canManage: (actor: TMemberActor, member: TMember) => boolean
}): Promise<TMember> => {
  const saved = await memberRepository.findUniqueById({ id, companyId })
  const member = saved && isMemberRole(saved.role) ? toMember(saved) : null
  if (!member || !canManage(actor, member)) {
    // Another editor may have changed or removed the member since the page loaded
    throw new ValidationError({
      message: 'Não foi possível alterar esse membro',
      action: 'Atualize a página: ele pode ter sido alterado por outra pessoa.'
    })
  }
  return member
}

const add = async (
  data: TMemberAddData,
  auditActor: TAuditActor
): Promise<void> => {
  const { companyId, actorUserId, actorRole, name, email, role, password } =
    addSchema.parse(data)
  if (!getAssignableRoles(actorRole).includes(role)) {
    throw new Error(`User ${actorUserId} can't add a member as ${role}`)
  }
  const member = await memberRepository.create(
    {
      companyId,
      role,
      user: { name, email, mustChangePassword: true },
      passwordHash: await hashPassword(password)
    },
    (created) =>
      buildMemberEvent({
        actor: auditActor,
        companyId,
        action: 'create',
        member: toMember(created),
        after: created
      })
  )
  if (member) return

  throw new z.ZodError([
    {
      code: 'custom',
      path: ['email'],
      message: 'Esse e-mail já é de um membro da empresa',
      input: email
    }
  ])
}

const changeRole = async (
  data: TMemberChangeRoleData,
  auditActor: TAuditActor
): Promise<void> => {
  const { companyId, actorUserId, actorRole, id, role } =
    changeRoleSchema.parse(data)
  const actor = { userId: actorUserId, role: actorRole }
  const member = await findManageable({
    id,
    companyId,
    actor,
    canManage: canManageMember
  })
  if (!getAssignableRoles(actorRole).includes(role)) {
    throw new Error(`User ${actorUserId} can't assign the role ${role}`)
  }
  await memberRepository.updateRole({ id, companyId, role }, (after) =>
    buildMemberEvent({
      actor: auditActor,
      companyId,
      action: 'update',
      member,
      before: member,
      after
    })
  )
}

const transferOwnership = async (
  data: TMemberActionData,
  auditActor: TAuditActor
): Promise<void> => {
  const { companyId, actorUserId, actorRole, id } =
    memberActionSchema.parse(data)
  const actor = { userId: actorUserId, role: actorRole }
  const newOwner = await findManageable({
    id,
    companyId,
    actor,
    canManage: canTransferOwnership
  })
  const members = await memberRepository.findManyByCompanyId(companyId)
  const owner = members.find(({ userId }) => userId === actorUserId)
  if (!owner) {
    throw new Error(`User ${actorUserId} is not a member of ${companyId}`)
  }
  const previousOwner = toMember(owner)
  await memberRepository.transferOwnership(
    {
      companyId,
      fromId: owner.id,
      toId: id,
      ownerRole: OWNER_ROLE,
      previousOwnerRole: ADMIN_ROLE
    },
    (changed) =>
      changed.map((after) => {
        const member = after.id === owner.id ? previousOwner : newOwner
        return buildMemberEvent({
          actor: auditActor,
          companyId,
          action: 'update',
          member,
          before: member,
          after
        })
      })
  )
}

const remove = async (
  data: TMemberActionData,
  auditActor: TAuditActor
): Promise<void> => {
  const { companyId, actorUserId, actorRole, id } =
    memberActionSchema.parse(data)
  const actor = { userId: actorUserId, role: actorRole }
  const member = await findManageable({
    id,
    companyId,
    actor,
    canManage: canManageMember
  })
  await memberRepository.remove({ id, companyId }, () =>
    buildMemberEvent({
      actor: auditActor,
      companyId,
      action: 'remove',
      member,
      before: member
    })
  )
}

export const memberModel = {
  findManyByCompanyId,
  add,
  changeRole,
  transferOwnership,
  remove
}
