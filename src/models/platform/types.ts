import { z } from 'zod'

import type { TPlatformCompanyRow } from '@/repositories/platform-repository'

import { createCompanySchema } from './schema'

export type TPlatformCompanyCreateData = z.input<typeof createCompanySchema>

export type TPlatformCompany = TPlatformCompanyRow
