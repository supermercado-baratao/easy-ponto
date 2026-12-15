import { Header } from '@/app/components/blocks/header'
import { SettingsPage } from '@/app/components/ui/custom/settings'

import { SETTINGS_PARENT } from '../_components/utils'
import { CompanyForm } from './_components/company-form/form'
import { SigningCertificateForm } from './_components/signing-certificate-form/signing-certificate-form'
import { getCompanySettingsData } from './data'

const CompanySettings = async () => {
  const { company, hasDevice, hasDeviceCompany, companyCommand, certificate } =
    await getCompanySettingsData()
  return (
    <>
      <Header title="Empresa" parent={SETTINGS_PARENT} />
      <SettingsPage
        title="Empresa"
        description="Os dados da empresa e o certificado digital que assina o AEJ."
      >
        <CompanyForm
          company={company}
          hasDevice={hasDevice}
          hasDeviceCompany={hasDeviceCompany}
          command={companyCommand}
        />
        <SigningCertificateForm certificate={certificate} />
      </SettingsPage>
    </>
  )
}

export default CompanySettings
