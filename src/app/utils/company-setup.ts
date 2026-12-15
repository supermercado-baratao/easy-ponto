import type { TCompanySetupStep } from '@/models/company/utils'

export const COMPANY_SETUP_STEP_LABELS: Record<TCompanySetupStep, string> = {
  device: 'Cadastre o relógio de ponto.',
  company: 'Preencha os dados da empresa ou traga-os do relógio.',
  'overtime-bands': 'Informe os adicionais de hora extra de cada tipo de dia.'
}
