import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import {
  SettingsPage,
  SettingsRow,
  SettingsSection
} from '@/app/components/ui/custom/settings'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { MAX_REPORT_FILE_MEGABYTES } from '@/models/time-card-report/utils'

import { SETTINGS_PARENT } from '../_components/utils'
import { ImportFileButton } from './_components/report-import/import-file-button'
import { getImportSettingsData } from './data'

const FILE_DESCRIPTION_ID = 'report-file-description'

const ImportSettings = async () => {
  const { hasDevice } = await getImportSettingsData()
  return (
    <>
      <Header title="Importação" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Importação"
        description="Traz do sistema de ponto anterior o que o relógio não guarda, na migração para o Easy Ponto."
      >
        <SettingsSection
          title="Relatório do sistema anterior"
          description="O relatório Cartão Ponto traz o setor, o cargo, a admissão, a matrícula da folha e a escala dos funcionários, as batidas incluídas e desconsideradas à mão e as justificativas. Os saldos são calculados pelo Easy Ponto, nunca importados."
        >
          <SettingsRow
            label="Relatório Cartão Ponto"
            description={`Em .xls, .xlsx ou .csv, com até ${MAX_REPORT_FILE_MEGABYTES} MB.`}
            descriptionId={FILE_DESCRIPTION_ID}
          >
            {hasDevice ? (
              <ImportFileButton descriptionId={FILE_DESCRIPTION_ID} />
            ) : (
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
            )}
          </SettingsRow>
        </SettingsSection>
      </SettingsPage>
    </>
  )
}

export default ImportSettings
