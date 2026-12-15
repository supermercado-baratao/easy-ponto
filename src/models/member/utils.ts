import {
  ADMIN_ROLE,
  EMPLOYEE_ROLE,
  OWNER_ROLE,
  VIEWER_ROLE
} from '@/models/account/utils'
import {
  buildAuditEvent,
  type TAuditAction,
  type TAuditActor
} from '@/models/audit-event/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'

import type { TMember, TMemberActor } from './types'

// The owner is never assigned: the role only moves to another member through the transfer, so the
// company always has exactly one owner
export const ASSIGNABLE_ROLES = [ADMIN_ROLE, VIEWER_ROLE] as const

export const isMemberRole = (role: string): boolean => role !== EMPLOYEE_ROLE

export const getAssignableRoles = (actorRole: string): string[] => {
  if (actorRole === OWNER_ROLE) return [...ASSIGNABLE_ROLES]
  if (actorRole === ADMIN_ROLE) return [VIEWER_ROLE]
  return []
}

export const canManageMember = (
  actor: TMemberActor,
  member: { userId: string; role: string }
): boolean =>
  actor.userId !== member.userId &&
  getAssignableRoles(actor.role).includes(member.role)

export const canTransferOwnership = (
  actor: TMemberActor,
  member: { userId: string; role: string }
): boolean => actor.role === OWNER_ROLE && canManageMember(actor, member)

// The member's account is not an employee, so the event names no `userId`
export const buildMemberEvent = ({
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
