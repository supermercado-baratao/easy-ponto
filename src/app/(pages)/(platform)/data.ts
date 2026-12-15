import { requirePlatformAdmin } from '@/entry/session'

export const getPlatformLayoutData = async (): Promise<{
  homePath: string | null
}> => {
  const { homePath } = await requirePlatformAdmin()
  return { homePath }
}
