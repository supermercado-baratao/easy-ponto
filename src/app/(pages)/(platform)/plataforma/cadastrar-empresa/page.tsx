import { FormCard } from '@/app/components/ui/custom/form'
import { CardContent } from '@/app/components/ui/shadcn/card'
import { requirePlatformAdmin } from '@/entry/session'

import { CreateCompanyForm } from './_components/create-company-form/form'

const CreateCompany = async () => {
  await requirePlatformAdmin()

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <FormCard
        title="Cadastrar empresa"
        titleAs="h1"
        description="Cadastre a empresa e o proprietário dela. O proprietário entra com o e-mail e configura a empresa. Você só vê os dados dela se o proprietário der acesso em Membros."
      >
        <CardContent>
          <CreateCompanyForm />
        </CardContent>
      </FormCard>
    </main>
  )
}

export default CreateCompany
