import { isCNPJ, isCPF } from 'validation-br'
import { z } from 'zod'

import { DOCUMENT_TYPES } from '@/constants/document-type'

const DOCUMENT_TYPE_VALUES = [
  String(DOCUMENT_TYPES.cnpj),
  String(DOCUMENT_TYPES.cpf)
] as const

// The form shows the documents with their punctuation, and the device takes only the characters
const documentSchema = z
  .string()
  .transform((value) => value.replaceAll(/[\s./-]/g, ''))

const schema = z.object({
  name: z.string().min(1).max(255),
  address: z.string().min(1).max(255),
  cpf: documentSchema.refine((value) => isCPF(value), {
    message: 'CPF inválido'
  }),
  tipoDoc: z.preprocess(String, z.enum(DOCUMENT_TYPE_VALUES).transform(Number)),
  cpfCnpj: documentSchema,
  cei: z.string(),
  registration: z.string().nullable().optional()
})

const refineDocument = (
  data: { tipoDoc: number; cpfCnpj: string },
  context: z.RefinementCtx
): void => {
  if (data.tipoDoc === DOCUMENT_TYPES.cpf && !isCPF(data.cpfCnpj)) {
    context.addIssue({
      code: 'invalid_value',
      values: [data.cpfCnpj],
      path: ['cpfCnpj'],
      message: 'CPF inválido'
    })
  }

  if (data.tipoDoc === DOCUMENT_TYPES.cnpj && !isCNPJ(data.cpfCnpj)) {
    context.addIssue({
      code: 'invalid_value',
      values: [data.cpfCnpj],
      path: ['cpfCnpj'],
      message: 'CNPJ inválido'
    })
  }
}

export const createSchema = schema.superRefine(refineDocument)

export const saveSchema = schema
  .extend({ id: z.uuid() })
  .superRefine(refineDocument)

export const updateSchema = schema
  .partial()
  .extend({
    id: z.uuid()
  })
  .superRefine((data, context) => {
    if (data.tipoDoc === DOCUMENT_TYPES.cpf) {
      if (!data.cpfCnpj || !isCPF(data.cpfCnpj)) {
        context.addIssue({
          code: 'invalid_value',
          values: [data.cpfCnpj],
          path: ['cpfCnpj'],
          message: 'CPF inválido'
        })
      }
      return
    }

    if (
      data.tipoDoc === DOCUMENT_TYPES.cnpj &&
      (!data.cpfCnpj || !isCNPJ(data.cpfCnpj))
    ) {
      context.addIssue({
        code: 'invalid_value',
        values: [data.cpfCnpj],
        path: ['cpfCnpj'],
        message: 'CNPJ inválido'
      })
    }
  })
