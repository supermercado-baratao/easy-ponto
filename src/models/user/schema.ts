import { z } from 'zod'

import { CPF_LENGTH, PIS_LENGTH } from '@/constants/length'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { durationSchema, minutesToTime } from '@/infra/time'

import {
  CONTRACT_TYPES,
  DEFAULT_CONTRACT_TYPE,
  DEVICE_REGISTRATION_MAX_LENGTH,
  DEVICE_USER_NAME_MAX_LENGTH,
  DISMISSAL_REASONS,
  getContractVariants,
  MAX_PART_TIME_MINUTES,
  type TContractType,
  type TContractVariant,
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

const parseContractVariant = (
  contractType: TContractType,
  value: string | undefined
): TContractVariant | null =>
  getContractVariants(contractType).find((variant) => variant === value) ?? null

const getMaxPartTimeMinutes = (variant: TContractVariant | null): number =>
  variant === 'with-overtime'
    ? MAX_PART_TIME_MINUTES['with-overtime']
    : MAX_PART_TIME_MINUTES['without-overtime']

const contractWeeklySchema = (
  variant: TContractVariant | null
): z.ZodType<number, string> => {
  const max = getMaxPartTimeMinutes(variant)
  return durationSchema(max, minutesToTime(max), '25:00')
}

const toDigits = (value: string): string => value.replaceAll(/\D/g, '')

// The fields the device keeps, which Easy Ponto sends to it (#231). The documents keep every digit, like the
// ones the synchronization saves, and their check digits are checked by the model only when they change,
// since the device may hold wrong ones
const nameSchema = z
  .string({ error: 'Digite o nome' })
  .trim()
  .min(1, 'Digite o nome')
  .max(
    DEVICE_USER_NAME_MAX_LENGTH,
    `Use até ${DEVICE_USER_NAME_MAX_LENGTH} caracteres`
  )

// Optional, since a clock of Portaria 671 identifies the employee by the CPF (#340)
const pisSchema = z
  .string()
  .transform(toDigits)
  .refine((pis) => pis.length <= PIS_LENGTH, 'O PIS tem 11 dígitos')
  .transform((pis) => (pis === '' ? null : pis.padStart(PIS_LENGTH, '0')))

const cpfSchema = z
  .string()
  .transform(toDigits)
  .refine((cpf) => cpf.length <= CPF_LENGTH, 'O CPF tem 11 dígitos')
  .transform((cpf) => (cpf === '' ? null : cpf.padStart(CPF_LENGTH, '0')))

const REGISTRATION_PATTERN = new RegExp(
  String.raw`^\d{0,${DEVICE_REGISTRATION_MAX_LENGTH}}$`
)

// The device keeps 0 for an employee without a registration
const registrationSchema = z
  .string()
  .trim()
  .refine(
    (registration) => REGISTRATION_PATTERN.test(registration),
    `Use só números, até ${DEVICE_REGISTRATION_MAX_LENGTH} dígitos`
  )
  .transform((registration) => (registration === '' ? '0' : registration))

export const statusSchema = z.enum(USER_STATUSES, {
  error: 'Selecione a situação'
})

export const updateSchema = z
  .object({
    id: z.uuidv4(),
    companyId: z.uuidv4(),
    // Left out, the saved value stays
    name: nameSchema.optional(),
    pis: pisSchema.optional(),
    cpf: cpfSchema.optional(),
    registration: registrationSchema.optional(),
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
    contractVariant: z.string().trim().optional(),
    contractWeeklyMinutes: z.string().trim().default(''),
    birthDate: z
      .union([z.iso.date({ error: 'Informe uma data válida' }), z.literal('')])
      .optional()
      .transform((value) =>
        value === '' || value === undefined ? null : value
      )
      .refine(
        (value) =>
          value === null || value < wallClockNow().format('YYYY-MM-DD'),
        { message: 'A data de nascimento deve ser antes de hoje' }
      ),
    position: optionalText,
    payrollPositionActive: z.stringbool().default(true),
    paidBreakExempt: z.stringbool().default(false),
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
  .superRefine(
    ({ contractType, contractVariant, contractWeeklyMinutes }, context) => {
      const variant = parseContractVariant(contractType, contractVariant)
      if (variant === null && getContractVariants(contractType).length > 0) {
        context.addIssue({
          code: 'custom',
          path: ['contractVariant'],
          message: 'Selecione o limite do contrato',
          input: contractVariant
        })
      }
      if (contractType !== 'part-time') return
      const { error } = contractWeeklySchema(variant).safeParse(
        contractWeeklyMinutes
      )
      const issues = error?.issues ?? []
      for (const { message } of issues) {
        context.addIssue({
          code: 'custom',
          path: ['contractWeeklyMinutes'],
          message,
          input: contractWeeklyMinutes
        })
      }
    }
  )
  .transform(({ jobFunctionIds, activeJobFunctionIds, ...data }) => ({
    ...data,
    untrackedReason:
      data.contractType === 'untracked' ? data.untrackedReason : null,
    contractVariant: parseContractVariant(
      data.contractType,
      data.contractVariant
    ),
    contractWeeklyMinutes:
      data.contractType === 'part-time'
        ? contractWeeklySchema(
            parseContractVariant(data.contractType, data.contractVariant)
          ).parse(data.contractWeeklyMinutes)
        : null,
    jobFunctions: jobFunctionIds.map((jobFunctionId) => ({
      jobFunctionId,
      active: activeJobFunctionIds.includes(jobFunctionId)
    }))
  }))

export const findManyByCompanyIdSchema = z.uuidv4()

export const createSchema = z.object({
  companyId: z.uuidv4(),
  name: nameSchema,
  pis: pisSchema.default(null),
  cpf: cpfSchema.default(null),
  registration: registrationSchema.default('0'),
  payrollNumber: optionalText,
  admissionDate: z
    .union([z.iso.date({ error: 'Informe uma data válida' }), z.literal('')])
    .optional()
    .transform((value) => (value ? dayjs(value).toDate() : null))
})

const requiredDateSchema = z.iso.date({ error: 'Informe uma data válida' })

const optionalDateSchema = z
  .union([requiredDateSchema, z.literal('')])
  .optional()
  .transform((value) => (value === '' || value === undefined ? null : value))

const dismissalReasonSchema = z
  .union([z.enum(DISMISSAL_REASONS), z.literal('')], {
    error: 'Selecione o motivo do desligamento'
  })
  .optional()
  .transform((reason) =>
    reason === '' || reason === undefined ? null : reason
  )

export const readmitSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4(),
  admissionDate: requiredDateSchema
})

export const undoReadmissionSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

export const updateEmploymentSchema = z
  .object({
    id: z.uuidv4(),
    userId: z.uuidv4(),
    companyId: z.uuidv4(),
    admissionDate: optionalDateSchema,
    dismissalDate: requiredDateSchema,
    dismissalReason: dismissalReasonSchema
  })
  .refine(
    ({ admissionDate, dismissalDate }) =>
      admissionDate === null || admissionDate <= dismissalDate,
    {
      path: ['dismissalDate'],
      message: 'A data do desligamento deve ser depois da admissão'
    }
  )
