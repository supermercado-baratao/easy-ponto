import { TriangleAlert } from 'lucide-react'

import { FormCard } from '@/app/components/ui/custom/form'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { CardContent } from '@/app/components/ui/shadcn/card'

import { BackToStartLink } from '../_components/back-to-start-link'
import { SetupForm } from './_components/setup-form/form'
import { getSetupPageData } from './data'

const Setup = async () => {
  const { isSetupTokenConfigured } = await getSetupPageData()

  return (
    <>
      <BackToStartLink />
      <FormCard
        title="Configuração inicial"
        titleAs="h1"
        description="O Easy Ponto ainda não tem nenhuma conta. Cadastre a empresa e a conta de quem vai administrá-la, usando o código de configuração definido na publicação do app."
      >
        <CardContent>
          {isSetupTokenConfigured ? (
            <SetupForm />
          ) : (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>A configuração inicial está bloqueada</AlertTitle>
              <AlertDescription>
                Defina o código de configuração (SETUP_TOKEN) nas variáveis de
                ambiente do app e publique o app de novo.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </FormCard>
    </>
  )
}

export default Setup
