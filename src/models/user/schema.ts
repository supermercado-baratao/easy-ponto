import { z } from 'zod'

import { dayjs } from '@/infra/dayjs'

import {
  CONTRACT_TYPES,
  DEFAULT_CONTRACT_TYPE,
  DISMISSAL_REASONS,
  UNTRACKED_REASONS,
  USER_SEXES,
  USER_STATUSES
} from './utils'

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' || value === undefined ? null : value))

const idsSchema = z
  .array(z.uuidv4())
  .default([])
  .transform((ids) => [...new Set(ids)])

export const statusSchema = z.enum(USER_STATUSES, {
  error: 'Selecione a situação'
})

export const updateSchema = z
  .object({
    id: z.uuidv4(),
    companyId: z.uuidv4(),
    status: statusSchema,
    sex: z
      .union([z.enum(USER_SEXES), z.literal('')], { error: 'Selecione o sexo' })
      .optional()
      .transform((sex) => (sex === '' || sex === undefined ? null : sex)),
    contractType: z
      .enum(CONTRACT_TYPES, { error: 'Selecione o tipo de contrato' })
      .default(DEFAULT_CONTRACT_TYPE),
    untrackedReason: z
      .union([z.enum(UNTRACKED_REASONS), z.literal('')], {
        error: 'Selecione o inciso do art. 62'
      })
      .optional()
      .transform((reason) =>
        reason === '' || reason === undefined ? null : reason
      ),
    position: optionalText,
    payrollPositionActive: z.stringbool().default(true),
    department: optionalText,
    payrollNumber: optionalText,
    admissionDate: z
      .union([z.iso.date({ error: 'Informe uma data válida' }), z.literal('')])
      .optional()
      .transform((value) => (value ? dayjs(value).toDate() : null)),
    dismissalDate: z
      .union([z.iso.date({ error: 'Informe uma data válida' }), z.literal('')])
      .optional()
      .transform((value) =>
        value === '' || value === undefined ? null : value
      ),
    dismissalReason: z
      .union([z.enum(DISMISSAL_REASONS), z.literal('')], {
        error: 'Selecione o motivo do desligamento'
      })
      .optional()
      .transform((reason) =>
        reason === '' || reason === undefined ? null : reason
      ),
    groupIds: idsSchema,
    jobFunctionIds: idsSchema,
    activeJobFunctionIds: idsSchema
  })
  .superRefine(({ contractType, untrackedReason }, context) => {
    if (contractType === 'untracked' && untrackedReason === null) {
      context.addIssue({
        code: 'custom',
        path: ['untrackedReason'],
        message: 'Selecione o inciso do art. 62',
        input: untrackedReason
      })
    }
  })
  .transform(({ jobFunctionIds, activeJobFunctionIds, ...data }) => ({
    ...data,
    untrackedReason:
      data.contractType === 'untracked' ? data.untrackedReason : null,
    jobFunctions: jobFunctionIds.map((jobFunctionId) => ({
      jobFunctionId,
      active: activeJobFunctionIds.includes(jobFunctionId)
    }))
  }))

export const findManyByCompanyIdSchema = z.uuidv4()
