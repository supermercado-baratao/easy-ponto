import { z } from 'zod'

// Anexo VI of Portaria 671, record 08: the developer's email has up to 50 characters
const EMAIL_MAX_LENGTH = 50

export const saveSchema = z.object({
  companyId: z.uuidv4(),
  // An empty file input sends a file without a name, which keeps the saved certificate
  file: z
    .instanceof(File)
    .optional()
    .transform((file) => (file && file.size > 0 ? file : undefined)),
  password: z.string().default(''),
  email: z
    .email('Informe um e-mail válido')
    .max(
      EMAIL_MAX_LENGTH,
      `O e-mail deve ter até ${EMAIL_MAX_LENGTH} caracteres`
    )
})

export const companySchema = z.object({ companyId: z.uuidv4() })
