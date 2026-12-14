import { redirect } from 'next/navigation'
import { connection } from 'next/server'

import { SIGN_IN_PATH } from '@/entry/session'
import { accountModel } from '@/models/account/model'

export const getSetupPageData = async (): Promise<{
  isSetupTokenConfigured: boolean
}> => {
  await connection()
  if (await accountModel.isSetUp()) redirect(SIGN_IN_PATH)
  return { isSetupTokenConfigured: accountModel.isSetupTokenConfigured() }
}
