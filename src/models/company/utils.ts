import { DOCUMENT_TYPES } from '@/constants/document-type'
import { CNPJ_LENGTH, CPF_LENGTH } from '@/constants/length'
import type { Company, OvertimeBand } from '@/infra/database/types'
import { normalizeLeftZeros } from '@/infra/normalize'
import type { TDeviceCompany } from '@/models/device/types'
import { getNationalHolidays } from '@/models/holiday/utils'
import { DEFAULT_JOURNEY_REGIME_VERSIONS } from '@/models/journey-regime/utils'
import {
  DEFAULT_JOURNEY_RULES,
  hasOvertimeBands
} from '@/models/journey-rules/utils'
import { DEFAULT_JUSTIFICATION_TYPES } from '@/models/justification-type/utils'
import { DEFAULT_PUNCH_REASONS } from '@/models/punch-reason/utils'
import type { TCompanyCreateData } from '@/repositories/company-repository'

import type { TCompanyChange, TDeviceCompanyField } from './types'

const SLUG_SUFFIX_LENGTH = 6

// The slug is only the unique key better-auth requires for an organization, never shown, so a
// random suffix keeps two companies with the same name apart
export const toSlug = (name: string): string => {
  const base = name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
  const suffix = crypto.randomUUID().slice(0, SLUG_SUFFIX_LENGTH)
  return base ? `${base}-${suffix}` : suffix
}

// Every new company starts with the same defaults, whoever creates it (the setup or the platform admin)
export const getCompanyDefaults = (): Omit<TCompanyCreateData, 'company'> => ({
  justificationTypes: DEFAULT_JUSTIFICATION_TYPES,
  punchReasons: DEFAULT_PUNCH_REASONS,
  journeyRules: DEFAULT_JOURNEY_RULES,
  journeyRegimeVersions: [...DEFAULT_JOURNEY_REGIME_VERSIONS],
  holidays: getNationalHolidays()
})

export const COMPANY_SETUP_STEPS = [
  'device',
  'company',
  'overtime-bands'
] as const

export type TCompanySetupStep = (typeof COMPANY_SETUP_STEPS)[number]

// A company starts without the device and with only its name (#94): the rest is read from the device or
// typed in, except the overtime percentages of its agreement (#105)
export const getMissingSetupSteps = (
  {
    deviceCredentialsId,
    cpfCnpj
  }: Pick<Company, 'deviceCredentialsId' | 'cpfCnpj'>,
  overtimeBands: Pick<OvertimeBand, 'dayKind'>[]
): TCompanySetupStep[] =>
  COMPANY_SETUP_STEPS.filter((step) => {
    switch (step) {
      case 'device': {
        return !deviceCredentialsId
      }
      case 'company': {
        return !cpfCnpj
      }
      case 'overtime-bands': {
        return !hasOvertimeBands(overtimeBands)
      }
    }
  })

export const isCompanyConfigured = (
  company: Pick<Company, 'deviceCredentialsId' | 'cpfCnpj'>,
  overtimeBands: Pick<OvertimeBand, 'dayKind'>[]
): boolean => getMissingSetupSteps(company, overtimeBands).length === 0

export const DEVICE_COMPANY_FIELDS = [
  'name',
  'address',
  'cpf',
  'tipoDoc',
  'cpfCnpj',
  'cei'
] as const satisfies readonly (keyof TDeviceCompany)[]

export const DEVICE_COMPANY_FIELD_LABELS: Record<TDeviceCompanyField, string> =
  {
    name: 'Nome',
    address: 'Endereço',
    cpf: 'CPF do Responsável',
    tipoDoc: 'Tipo de Documento',
    cpfCnpj: 'CPF/CNPJ',
    cei: 'CEI'
  }

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  [DOCUMENT_TYPES.cnpj]: `${DOCUMENT_TYPES.cnpj} - CNPJ`,
  [DOCUMENT_TYPES.cpf]: `${DOCUMENT_TYPES.cpf} - CPF`
}

const toDigits = (value: string | null): string =>
  value ? value.replaceAll(/\D/g, '') : ''

// The data goes as the device returns it, with every digit of the documents and 0 for a missing CEI, so
// the copy saved after a successful send matches the next synchronization (#270)
export const toDeviceCompany = (
  company: Pick<Company, TDeviceCompanyField>
): TDeviceCompany | null => {
  const { tipoDoc, cpfCnpj } = company
  if (tipoDoc === null || !cpfCnpj) return null
  return {
    name: company.name,
    address: company.address ?? '',
    cpf: normalizeLeftZeros(toDigits(company.cpf), CPF_LENGTH),
    tipoDoc,
    cpfCnpj: normalizeLeftZeros(
      toDigits(cpfCnpj),
      tipoDoc === DOCUMENT_TYPES.cnpj ? CNPJ_LENGTH : CPF_LENGTH
    ),
    cei: String(Number(toDigits(company.cei)))
  }
}

const toText = (value: string | number | null): string =>
  value === null ? '' : String(value)

const formatValue = (
  field: TDeviceCompanyField,
  value: string | number | null
): string | null => {
  const text = toText(value)
  if (!text) return null
  return field === 'tipoDoc' ? (DOCUMENT_TYPE_LABELS[text] ?? text) : text
}

export const diffDeviceCompany = (
  company: Pick<Company, TDeviceCompanyField>,
  deviceCompany: TDeviceCompany
): TCompanyChange[] =>
  DEVICE_COMPANY_FIELDS.filter(
    (field) => toText(company[field]) !== toText(deviceCompany[field])
  ).map((field) => ({
    field,
    label: DEVICE_COMPANY_FIELD_LABELS[field],
    current: formatValue(field, company[field]),
    device: formatValue(field, deviceCompany[field])
  }))
