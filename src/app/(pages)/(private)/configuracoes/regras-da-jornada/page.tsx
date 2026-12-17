import { Header } from '@/app/components/blocks/header'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { SettingsPage } from '@/app/components/ui/custom/settings'

import { SETTINGS_PARENT } from '../_components/utils'
import { JourneyRulesForm } from './_components/journey-rules-form/journey-rules-form'
import { getJourneyRulesSettingsData } from './data'

const JourneyRulesSettings = async () => {
  const { journeyRules } = await getJourneyRulesSettingsData()
  return (
    <>
      <Header title="Regras da jornada" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Regras da jornada"
        description={
          <>
            Os valores começam com os da CLT. Altere-os se a convenção ou o
            acordo coletivo da empresa prevê outros, e confirme-os com a
            contabilidade. Saiba mais no{' '}
            <GuideLink guide="journeyRules">
              guia das regras da jornada
            </GuideLink>
            .
          </>
        }
      >
        <JourneyRulesForm journeyRules={journeyRules} />
      </SettingsPage>
    </>
  )
}

export default JourneyRulesSettings
