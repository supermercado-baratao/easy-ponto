'use server'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requirePlatformAdmin } from '@/entry/session'
import { platformModel } from '@/models/platform/model'

import type { TCreateCompanyFormState } from './types'

export const createCompany = async (
  state: TCreateCompanyFormState,
  formData: FormData
): Promise<TCreateCompanyFormState> => {
  const { actor } = await requirePlatformAdmin()
  const values = {
    companyName: formData.get('companyName') as string,
    name: formData.get('name') as string,
    email: formData.get('email') as string
  }
  const result = await handleFormAction(
    withActor(platformModel.createCompany, actor),
    state,
    formData
  )
  // React resets the form after the action, so the typed values (but never the password) come back
  // as the defaults on an error (#56)
  return { ...result, values: result.success ? undefined : values }
}
