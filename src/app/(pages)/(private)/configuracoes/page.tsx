import { Header } from '@/app/components/blocks/header'
import {
  SettingsPage,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { getMissingSetupSteps } from '@/models/company/utils'

import { SectionSummaries } from './_components/section-summaries'
import { SetupSteps } from './_components/setup-steps'
import { getSettingsOverviewData } from './data'

const getTitle = (missing: number): string => {
  if (missing === 0) return 'Visão geral'
  return missing === 1
    ? 'Falta 1 passo para começar'
    : `Faltam ${missing} passos para começar`
}

const Settings = async () => {
  const { company, hasDevice, overtimeBands, summaries } =
    await getSettingsOverviewData()
  const missingSteps = getMissingSetupSteps(
    { cpfCnpj: company.cpfCnpj, hasDevice },
    overtimeBands
  )
  return (
    <>
      <Header title="Configurações" isTrail />
      <SettingsPage
        title={getTitle(missingSteps.length)}
        description={
          missingSteps.length > 0
            ? 'Os Registros de Ponto abrem assim que os passos do primeiro acesso estiverem prontos.'
            : 'O que está configurado em cada seção, e o que ainda pede atenção.'
        }
      >
        {missingSteps.length > 0 && <SetupSteps missingSteps={missingSteps} />}
        <SettingsSection title="Seções">
          <SectionSummaries summaries={summaries} />
        </SettingsSection>
      </SettingsPage>
    </>
  )
}

export default Settings
