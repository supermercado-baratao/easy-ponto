import { Header } from '@/app/components/blocks/header'
import { GuideLink } from '@/app/components/ui/custom/guide-link'
import {
  SettingsPage,
  SettingsRow,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { DAY_KIND_LABELS, DAY_KINDS } from '@/models/journey-rules/utils'

import { SETTINGS_PARENT } from '../_components/utils'
import { OvertimeBandsSheet } from './_components/overtime-bands-form/overtime-bands-sheet'
import { describeOvertimeBands } from './_components/overtime-bands-form/utils'
import { getOvertimeBandsSettingsData } from './data'

const OvertimeBandsSettings = async () => {
  const { overtimeBands } = await getOvertimeBandsSettingsData()
  return (
    <>
      <Header title="Adicionais de hora extra" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Adicionais de hora extra"
        description={
          <>
            O adicional de cada tipo de dia, conforme a convenção ou o acordo
            coletivo da empresa. Saiba mais no{' '}
            <GuideLink guide="overtimeBands">
              guia dos adicionais de hora extra
            </GuideLink>
            .
          </>
        }
      >
        <SettingsSection
          title="Adicionais por tipo de dia"
          action={<OvertimeBandsSheet overtimeBands={overtimeBands} />}
        >
          {DAY_KINDS.map((dayKind) => {
            const bands = overtimeBands.filter(
              (band) => band.dayKind === dayKind
            )
            return (
              <SettingsRow key={dayKind} label={DAY_KIND_LABELS[dayKind]}>
                {bands.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Não definido</p>
                ) : (
                  <ul className="text-sm tabular-nums">
                    {describeOvertimeBands(bands).map((band) => (
                      <li key={band}>{band}</li>
                    ))}
                  </ul>
                )}
              </SettingsRow>
            )
          })}
        </SettingsSection>
      </SettingsPage>
    </>
  )
}

export default OvertimeBandsSettings
