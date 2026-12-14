import { requireEditor } from '@/entry/session'

export const getImportSettingsData = async (): Promise<{
  hasDevice: boolean
}> => {
  const { company } = await requireEditor()
  return { hasDevice: !!company.deviceCredentials }
}
