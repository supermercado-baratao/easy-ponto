import type { TCompanySetupStep } from '@/models/company/utils'

export const SETTINGS_PATHS = {
  overview: '/configuracoes',
  company: '/configuracoes/empresa',
  device: '/configuracoes/relogio',
  journeyRules: '/configuracoes/regras-da-jornada',
  overtimeBands: '/configuracoes/adicionais',
  regime: '/configuracoes/regime',
  import: '/configuracoes/importacao'
} as const

export const COMPANY_SETUP_STEP_PATHS: Record<TCompanySetupStep, string> = {
  device: SETTINGS_PATHS.device,
  company: SETTINGS_PATHS.company,
  'overtime-bands': SETTINGS_PATHS.overtimeBands
}
