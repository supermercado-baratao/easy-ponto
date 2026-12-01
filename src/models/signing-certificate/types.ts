import type { z } from 'zod'

import type { SigningCertificate } from '@/infra/database/types'

import type { companySchema, saveSchema } from './schema'

export type TSigningCertificateSaveData = z.input<typeof saveSchema>

export type TSigningCertificateCompanyParams = z.input<typeof companySchema>

// The file and the password never leave the server, like the device password (#54)
export type TSigningCertificateSummary = Pick<
  SigningCertificate,
  | 'holderName'
  | 'holderDocument'
  | 'validFrom'
  | 'validUntil'
  | 'email'
  | 'updatedAt'
>
