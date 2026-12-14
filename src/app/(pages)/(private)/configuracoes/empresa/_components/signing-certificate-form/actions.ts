'use server'

import { refresh } from 'next/cache'

import { handleAction } from '@/entry/action'
import { handleFormAction } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { signingCertificateModel } from '@/models/signing-certificate/model'

import type {
  TRemoveSigningCertificateState,
  TSigningCertificateFormState
} from './types'

export const saveSigningCertificate = async (
  state: TSigningCertificateFormState,
  formData: FormData
): Promise<TSigningCertificateFormState> => {
  const { company } = await requireEditor()
  const email = formData.get('email')?.toString()
  formData.set('companyId', company.id)
  const { success, errors, fatalError, message, action } =
    await handleFormAction(signingCertificateModel.save, state, formData)
  if (success) refresh()
  // The file and the password never travel back to the client (#54, #56)
  return {
    success,
    errors,
    fatalError,
    message,
    action,
    values: success ? undefined : { email }
  }
}

export const removeSigningCertificate =
  async (): Promise<TRemoveSigningCertificateState> => {
    const { company } = await requireEditor()
    return await handleAction(async () => {
      await signingCertificateModel.remove({ companyId: company.id })
      refresh()
      return null
    })
  }
