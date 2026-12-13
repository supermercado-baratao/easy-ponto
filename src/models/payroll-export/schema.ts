import { z } from 'zod'

import type { TPayrollEventReference } from './types'
import {
  CODE_FIELD_PREFIX,
  MAX_PAYROLL_EVENT_CODE_LENGTH,
  parsePayrollCodeFieldName,
  PAYROLL_EXPORT_FORMATS
} from './utils'

export const companyIdSchema = z.uuidv4()

export const formatSchema = z.enum(PAYROLL_EXPORT_FORMATS)

const codeSchema = z
  .string()
  .trim()
  .max(MAX_PAYROLL_EVENT_CODE_LENGTH)
  .transform((code) => (code === '' ? null : code))

// A code field of no event is refused instead of saved, and the other fields of the form are left out
export const saveCodesSchema = z
  .object({ companyId: companyIdSchema })
  .catchall(z.unknown())
  .transform(({ companyId, ...fields }, context) => {
    const codes: (TPayrollEventReference & { code: string })[] = []
    for (const [name, value] of Object.entries(fields)) {
      if (!name.startsWith(CODE_FIELD_PREFIX)) continue
      const reference = parsePayrollCodeFieldName(name)
      const code = codeSchema.safeParse(value)
      if (!reference || !code.success) {
        context.addIssue({
          code: 'custom',
          message: reference
            ? `Informe um código de até ${MAX_PAYROLL_EVENT_CODE_LENGTH} caracteres.`
            : 'Evento desconhecido.',
          path: [name]
        })
        continue
      }
      if (code.data !== null) codes.push({ ...reference, code: code.data })
    }
    return { companyId, codes }
  })

export const exportSchema = z.object({
  companyId: companyIdSchema,
  format: formatSchema,
  initialDate: z.string().optional(),
  finalDate: z.string().optional()
})
