'use server'

import { refresh } from 'next/cache'

import { handleFormAction, withActor } from '@/entry/form-action'
import { requireEditor } from '@/entry/session'
import { deviceModel } from '@/models/device/model'

import type { TDeviceFormState } from './types'

export const save = async (
  state: TDeviceFormState,
  formData: FormData
): Promise<TDeviceFormState> => {
  const { company, actor } = await requireEditor()
  const getValue = (name: string): string | undefined =>
    formData.get(name)?.toString()
  // React resets the form after the action, so the typed values come back as the defaults on an error.
  // The password is left out, so it never travels back to the client (#54, #56)
  const values = {
    name: getValue('name'),
    model: getValue('model'),
    ip: getValue('ip'),
    login: getValue('login'),
    syncStartDate: getValue('syncStartDate')
  }
  formData.set('companyId', company.id)
  const isNew = !getValue('id')
  const result = isNew
    ? await handleFormAction(
        withActor(deviceModel.create, actor),
        state,
        formData
      )
    : await handleFormAction(
        withActor(deviceModel.update, actor),
        state,
        formData
      )
  if (result.success) refresh()
  return { ...result, values: result.success ? undefined : values }
}
