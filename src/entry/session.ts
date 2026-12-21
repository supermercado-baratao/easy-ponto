import { isAPIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { z } from 'zod'

import { auth, type TAuthSession } from '@/infra/auth'
import type {
  TCompanyWithDeviceCredentials,
  TMemberWithCompany,
  User
} from '@/infra/database/types'
import { InvalidSetupTokenError } from '@/models/account/errors'
import { accountModel } from '@/models/account/model'
import type {
  TAccountSetupData,
  TChangePasswordData,
  TCpfSignInData,
  TEmailSignInData,
  TSignInCredentials
} from '@/models/account/types'
import { canEdit, EMPLOYEE_ROLE } from '@/models/account/utils'
import type { TAuditActor } from '@/models/audit-event/utils'
import { userModel } from '@/models/user/model'

export const SIGN_IN_PATH = '/entrar'
export const SETUP_PATH = '/configuracao-inicial'
export const CHANGE_PASSWORD_PATH = '/trocar-senha'
export const PRIVATE_HOME_PATH = '/dashboard'
export const EMPLOYEE_HOME_PATH = '/meu-ponto'

export type TCompanySession = {
  user: TAuthSession['user']
  // Who the activity log names, taken from the session, never from the client (#226)
  actor: TAuditActor
  role: string
  canEdit: boolean
  isPlatformAdmin: boolean
  company: TCompanyWithDeviceCredentials
  companies: { id: string; name: string; role: string }[]
}

export const getSession = cache(
  async (): Promise<TAuthSession | null> =>
    await auth.api.getSession({ headers: await headers() })
)

const getMemberships = cache(
  async (authUserId: string): Promise<TMemberWithCompany[]> =>
    await accountModel.findMemberships(authUserId)
)

const getActiveMembership = async (
  session: TAuthSession
): Promise<TMemberWithCompany | null> => {
  const memberships = await getMemberships(session.user.id)
  return (
    memberships.find(
      ({ organizationId }) =>
        organizationId === session.session.activeOrganizationId
    ) ?? null
  )
}

export const getHomePath = async (): Promise<string | null> => {
  const session = await getSession()
  if (!session) return null
  if (session.user.mustChangePassword) return CHANGE_PASSWORD_PATH
  const membership = await getActiveMembership(session)
  if (!membership) return null
  return membership.role === EMPLOYEE_ROLE
    ? EMPLOYEE_HOME_PATH
    : PRIVATE_HOME_PATH
}

export const requireSession = async (): Promise<TAuthSession> => {
  const session = await getSession()
  if (!session) redirect(SIGN_IN_PATH)
  return session
}

export const requireMembership = async (): Promise<{
  session: TAuthSession
  membership: TMemberWithCompany
}> => {
  const session = await requireSession()
  if (session.user.mustChangePassword) redirect(CHANGE_PASSWORD_PATH)
  const membership = await getActiveMembership(session)
  if (!membership) redirect(SIGN_IN_PATH)
  return { session, membership }
}

export const requireCompany = async (): Promise<TCompanySession> => {
  const { session, membership } = await requireMembership()
  if (membership.role === EMPLOYEE_ROLE) redirect(EMPLOYEE_HOME_PATH)
  const memberships = await getMemberships(session.user.id)
  return {
    user: session.user,
    actor: { id: session.user.id, name: session.user.name },
    role: membership.role,
    canEdit: canEdit(membership.role),
    isPlatformAdmin: session.user.isPlatformAdmin === true,
    company: membership.company,
    companies: memberships
      .filter(({ role }) => role !== EMPLOYEE_ROLE)
      .map(({ role, company: { id, name } }) => ({ id, name, role }))
  }
}

export const requireEditor = async (): Promise<TCompanySession> => {
  const companySession = await requireCompany()
  if (!companySession.canEdit) redirect(PRIVATE_HOME_PATH)
  return companySession
}

// The platform pages show no company's data, so they ask for no membership (#255)
export const requirePlatformAdmin = async (): Promise<{
  actor: TAuditActor
  homePath: string | null
}> => {
  const session = await requireSession()
  if (session.user.mustChangePassword) redirect(CHANGE_PASSWORD_PATH)
  const homePath = await getHomePath()
  if (!session.user.isPlatformAdmin) redirect(homePath ?? SIGN_IN_PATH)
  return {
    actor: { id: session.user.id, name: session.user.name },
    homePath
  }
}

// The employee of /meu-ponto comes from the signed-in account, never from the URL or the client (#227)
export const requireEmployee = async (): Promise<{
  companyId: string
  user: User
}> => {
  const { session, membership } = await requireMembership()
  const companyId = membership.company.id
  const user = await userModel.findByAuthUserId({
    companyId,
    authUserId: session.user.id
  })
  // /meu-ponto tells the account its employee registration wasn't found, instead of an error in the action
  if (!user) redirect(EMPLOYEE_HOME_PATH)
  return { companyId, user }
}

const toFieldError = (field: string, message: string): z.ZodError =>
  new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])

const signIn = async (
  credentials: TSignInCredentials,
  invalidMessage: string
): Promise<void> => {
  try {
    await auth.api.signInEmail({ body: credentials, headers: await headers() })
  } catch (error) {
    if (isAPIError(error) && error.status === 'UNAUTHORIZED') {
      throw toFieldError('password', invalidMessage)
    }
    throw error
  }
}

export const signInWithEmail = async (data: TEmailSignInData): Promise<void> =>
  await signIn(
    accountModel.toEmailCredentials(data),
    'E-mail ou senha incorretos'
  )

export const signInWithCpf = async (data: TCpfSignInData): Promise<void> =>
  await signIn(accountModel.toCpfCredentials(data), 'CPF ou senha incorretos')

// Under its field, the wrong code stays in view and gets the focus, while a toast goes away (#307)
const setUpWithFieldErrors = async (
  data: TAccountSetupData
): Promise<{ credentials: TSignInCredentials }> => {
  try {
    return await accountModel.setup(data)
  } catch (error) {
    if (error instanceof InvalidSetupTokenError) {
      throw toFieldError('setupToken', `${error.message} ${error.action}`)
    }
    throw error
  }
}

export const setUpFirstAccount = async (
  data: TAccountSetupData
): Promise<void> => {
  const { credentials } = await setUpWithFieldErrors(data)
  await auth.api.signInEmail({ body: credentials, headers: await headers() })
}

export const signOut = async (): Promise<void> => {
  await auth.api.signOut({ headers: await headers() })
}

export const changePassword = async (
  data: TChangePasswordData
): Promise<void> => {
  const session = await requireSession()
  const passwords = accountModel.parseChangePassword(data)
  try {
    await auth.api.changePassword({
      body: { ...passwords, revokeOtherSessions: true },
      headers: await headers()
    })
  } catch (error) {
    if (isAPIError(error) && error.status === 'BAD_REQUEST') {
      throw toFieldError('currentPassword', 'Senha atual incorreta')
    }
    throw error
  }
  await accountModel.completePasswordChange(session.user.id)
}

export const switchCompany = async (companyId: string): Promise<void> => {
  const { session } = await requireMembership()
  const memberships = await getMemberships(session.user.id)
  if (memberships.every(({ organizationId }) => organizationId !== companyId)) {
    throw new Error(
      `User ${session.user.id} is not a member of company ${companyId}`
    )
  }
  await auth.api.setActiveOrganization({
    body: { organizationId: companyId },
    headers: await headers()
  })
}
