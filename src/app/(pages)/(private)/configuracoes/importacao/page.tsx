import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import {
  SettingsPage,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { SETTINGS_PATHS } from '@/app/utils/settings'

import { SETTINGS_PARENT } from '../_components/utils'
import { ReportImport } from './_components/report-import/report-import'
import { getImportSettingsData } from './data'

const ImportSettings = async () => {
  const { hasDevice, shiftPatterns, punchReasons } =
    await getImportSettingsData()
  return (
    <>
      <Header title="Importação" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Importação"
        description="Traz do sistema de ponto anterior o que o relógio não guarda, na migração para o Easy Ponto: os dados dos funcionários, as escalas, as batidas incluídas e desconsideradas à mão e as justificativas. Os saldos são calculados pelo Easy Ponto, nunca importados."
      >
        {hasDevice ? (
          <ReportImport
            shiftPatterns={shiftPatterns}
            punchReasons={punchReasons}
          />
        ) : (
          <SettingsSection title="Relatório do sistema anterior">
            <p className="text-sm text-muted-foreground">
              O relatório completa os dados lidos do relógio, então{' '}
              <Link
                href={SETTINGS_PATHS.device}
                className="text-foreground underline underline-offset-4"
              >
                cadastre o relógio de ponto
              </Link>{' '}
              antes de importá-lo.
            </p>
          </SettingsSection>
        )}
      </SettingsPage>
    </>
  )
}

export default ImportSettings
