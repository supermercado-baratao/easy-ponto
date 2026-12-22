import { synchronizationTokenRepository } from '@/repositories/synchronization-token-repository'

import { InvalidSynchronizationTokenError } from './errors'
import { generateSchema } from './schema'
import type { TSynchronizationTokenSummary } from './types'
import {
  generateToken,
  hashToken,
  LAST_CONTACT_INTERVAL_SECONDS
} from './utils'

// The token is shown once: only its hash is saved, and a new one replaces the previous (#196)
const generate = async (input: {
  companyId: string
  createdById: string
}): Promise<string> => {
  const { companyId, createdById } = generateSchema.parse(input)
  const token = generateToken()
  await synchronizationTokenRepository.save({
    companyId,
    createdById,
    tokenHash: hashToken(token)
  })
  return token
}

const findCompanyId = async (token: string): Promise<string> => {
  const saved = await synchronizationTokenRepository.findUniqueByTokenHash(
    hashToken(token)
  )
  if (!saved) throw new InvalidSynchronizationTokenError()
  const now = new Date()
  await synchronizationTokenRepository.touch({
    id: saved.id,
    now,
    before: new Date(now.getTime() - LAST_CONTACT_INTERVAL_SECONDS * 1000)
  })
  return saved.companyId
}

const findSummary = async (
  companyId: string
): Promise<TSynchronizationTokenSummary | null> => {
  const token =
    await synchronizationTokenRepository.findUniqueByCompanyId(companyId)
  return token && { createdAt: token.createdAt, lastUsedAt: token.lastUsedAt }
}

export const synchronizationTokenModel = {
  generate,
  findCompanyId,
  findSummary
}
