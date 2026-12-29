import { z } from 'zod'

import { DEVICE_MODELS } from './utils'

export const DEVICE_NAME_MAX_LENGTH = 40

export const deviceReferenceSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

const connectionSchema = z.object({
  companyId: z.uuidv4(),
  name: z
    .string('Nome é obrigatório')
    .trim()
    .min(1, 'Nome é obrigatório')
    .max(
      DEVICE_NAME_MAX_LENGTH,
      `O nome deve ter até ${DEVICE_NAME_MAX_LENGTH} caracteres`
    ),
  model: z.enum(DEVICE_MODELS, 'Modelo é obrigatório'),
  ip: z.ipv4('Informe um endereço IPV4 válido'),
  login: z.string('Login é obrigatório').min(1, 'Login é obrigatório'),
  password: z.string('Senha é obrigatória').min(1, 'Senha é obrigatória'),
  syncStartDate: z.iso.date({ error: 'Informe uma data válida' })
})

export const createSchema = connectionSchema

export const updateSchema = connectionSchema.extend({ id: z.uuidv4() })
