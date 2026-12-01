import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { signingCertificates } from '@/infra/database/schema'
import type { SigningCertificate, TInputData } from '@/infra/database/types'

export const signingCertificateRepository = {
  findByCompanyId: async (
    companyId: string
  ): Promise<SigningCertificate | null> =>
    (await database.query.signingCertificates.findFirst({
      where: { companyId }
    })) ?? null,

  upsert: async (
    data: TInputData<SigningCertificate>
  ): Promise<SigningCertificate> => {
    const [certificate] = await database
      .insert(signingCertificates)
      .values(data)
      .onConflictDoUpdate({
        target: signingCertificates.companyId,
        set: { ...data, updatedAt: new Date() }
      })
      .returning()
    return certificate
  },

  updateEmail: async ({
    companyId,
    email
  }: Pick<
    SigningCertificate,
    'companyId' | 'email'
  >): Promise<SigningCertificate | null> => {
    const [certificate = null] = await database
      .update(signingCertificates)
      .set({ email })
      .where(eq(signingCertificates.companyId, companyId))
      .returning()
    return certificate
  },

  delete: async (companyId: string): Promise<SigningCertificate | null> => {
    const [certificate = null] = await database
      .delete(signingCertificates)
      .where(eq(signingCertificates.companyId, companyId))
      .returning()
    return certificate
  }
}
