import { z } from 'zod'

import { passwordSchema } from '@/models/account/schema'
import { isEmployeeEmail } from '@/models/account/utils'

export const createCompanySchema = z.object({
  companyName: z
    .string('Informe o nome da empresa')
    .trim()
    .min(1, 'Informe o nome da empresa'),
  name: z
    .string('Informe o nome do proprietário')
    .trim()
    .min(1, 'Informe o nome do proprietário'),
  // The employees' accounts are created by the synchronization and sign in with the CPF
  email: z
    .email('Informe um e-mail válido')
    .trim()
    .toLowerCase()
    .refine(
      (email) => !isEmployeeEmail(email),
      'Use o e-mail da pessoa, não o de funcionário'
    ),
  password: passwordSchema
})
