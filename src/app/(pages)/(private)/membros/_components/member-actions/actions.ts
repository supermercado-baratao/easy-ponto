'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { requireEditor } from '@/entry/session'
import type { TAuditActor } from '@/models/audit-event/utils'
import { memberModel } from '@/models/member/model'

import type { TMemberActionState } from './types'

const getActorData = async (): Promise<{
  data: { companyId: string; actorUserId: string; actorRole: string }
  auditActor: TAuditActor
}> => {
  const { user, role, company, actor } = await requireEditor()
  return {
    data: { companyId: company.id, actorUserId: user.id, actorRole: role },
    auditActor: actor
  }
}

const runMemberAction = async (
  action: () => Promise<void>
): Promise<TMemberActionState> =>
  await handleAction(async () => {
    await action()
    refresh()
    return null
  })

export const changeMemberRole = async ({
  id,
  role
}: {
  id: string
  role: string
}): Promise<TMemberActionState> => {
  const { data, auditActor } = await getActorData()
  return await runMemberAction(() =>
    memberModel.changeRole({ ...data, id, role }, auditActor)
  )
}

export const transferOwnership = async (
  _state: TMemberActionState,
  formData: FormData
): Promise<TMemberActionState> => {
  const { data, auditActor } = await getActorData()
  return await runMemberAction(() =>
    memberModel.transferOwnership(
      { ...data, id: formData.get('id') as string },
      auditActor
    )
  )
}

export const removeMember = async (
  _state: TMemberActionState,
  formData: FormData
): Promise<TMemberActionState> => {
  const { data, auditActor } = await getActorData()
  return await runMemberAction(() =>
    memberModel.remove(
      { ...data, id: formData.get('id') as string },
      auditActor
    )
  )
}
