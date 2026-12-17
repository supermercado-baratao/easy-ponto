import { Header } from '@/app/components/blocks/header'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import { SettingsPage } from '@/app/components/ui/custom/settings'

import { SETTINGS_PARENT } from '../_components/utils'
import { RegimeVersions } from './_components/journey-regime/regime-versions'
import { getRegimeSettingsData } from './data'

const RegimeSettings = async () => {
  const { versions, overtimeBands, today } = await getRegimeSettingsData()
  return (
    <>
      <Header title="Regime de jornada" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Regime de jornada"
        description={
          <>
            Os limites da jornada, os descansos, o banco de horas, as faltas, os
            feriados, o trabalho noturno e as pausas remuneradas que a lei, a
            convenção ou o acordo coletivo definem, a partir de cada data. A
            central de pendências avisa das escalas que passam dos limites.
            Confirme os valores com a contabilidade. Saiba mais no{' '}
            <GuideLink guide="journeyRegime">
              guia do regime de jornada
            </GuideLink>
            .
          </>
        }
      >
        <RegimeVersions
          versions={versions}
          overtimeBands={overtimeBands}
          today={today}
        />
      </SettingsPage>
    </>
  )
}

export default RegimeSettings
