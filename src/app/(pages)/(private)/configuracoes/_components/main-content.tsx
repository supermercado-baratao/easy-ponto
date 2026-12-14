import { Info } from 'lucide-react'

import { Header } from '@/app/components/blocks/header'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { COMPANY_SETUP_STEP_LABELS } from '@/app/utils/company-setup'
import type {
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  Synchronization,
  TCompanyWithDeviceCredentials
} from '@/infra/database/types'
import {
  getMissingSetupSteps,
  isCompanyConfigured
} from '@/models/company/utils'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'
import type { TCompanyDevices } from '@/models/synchronization/types'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

import { CompanyForm } from './company-form/form'
import { DeviceForm } from './device-form/device-form'
import { ImportFileButton } from './import-file-button/import-file-button'
import { JourneyRegimeCard } from './journey-regime/journey-regime-card'
import { JourneyRulesForm } from './journey-rules-form/journey-rules-form'
import { OvertimeBandsForm } from './overtime-bands-form/overtime-bands-form'
import { SigningCertificateForm } from './signing-certificate-form/signing-certificate-form'
import { SynchronizationCard } from './synchronization-card/synchronization-card'

export const MainContent = ({
  company: { deviceCredentials, ...company },
  journeyRules,
  overtimeBands,
  regimeVersions,
  certificate,
  synchronizationToken,
  synchronizations,
  devices,
  datetimeCommand,
  today
}: {
  company: TCompanyWithDeviceCredentials
  journeyRules: JourneyRules
  overtimeBands: OvertimeBand[]
  regimeVersions: JourneyRegimeVersion[]
  certificate: TSigningCertificateSummary | null
  synchronizationToken: TSynchronizationTokenSummary | null
  synchronizations: Synchronization[]
  devices: TCompanyDevices | null
  datetimeCommand: TDeviceCommandSummary | null
  today: string
}) => (
  <>
    <Header title="Configurações">
      {deviceCredentials && <ImportFileButton />}
    </Header>

    <_MainContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {!isCompanyConfigured(company, overtimeBands) && (
        <Alert role="status" className="lg:col-span-2">
          <Info aria-hidden="true" />
          <AlertTitle>Configure o Easy Ponto para começar</AlertTitle>
          <AlertDescription>
            <ul className="list-inside list-disc">
              {getMissingSetupSteps(company, overtimeBands).map((step) => (
                <li key={step}>{COMPANY_SETUP_STEP_LABELS[step]}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <DeviceForm
        deviceCredentials={
          deviceCredentials && {
            model: deviceCredentials.model,
            ip: deviceCredentials.ip,
            login: deviceCredentials.login,
            serialNumber:
              devices?.devices.find(({ id }) => id === devices.currentDeviceId)
                ?.serialNumber ?? null,
            updatedAt: deviceCredentials.updatedAt
          }
        }
      />
      <CompanyForm company={company} hasDevice={!!deviceCredentials} />
      {deviceCredentials && devices && (
        <SynchronizationCard
          syncStartDate={deviceCredentials.syncStartDate}
          devices={devices}
          token={synchronizationToken}
          history={synchronizations}
          datetimeCommand={datetimeCommand}
        />
      )}
      <SigningCertificateForm certificate={certificate} />
      <JourneyRulesForm journeyRules={journeyRules} />
      <OvertimeBandsForm overtimeBands={overtimeBands} />
      <JourneyRegimeCard
        versions={regimeVersions}
        overtimeBands={overtimeBands}
        today={today}
      />
    </_MainContent>
  </>
)
