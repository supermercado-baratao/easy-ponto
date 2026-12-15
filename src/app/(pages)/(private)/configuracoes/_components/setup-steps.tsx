import { cn } from 'cn'
import { Check } from 'lucide-react'
import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { COMPANY_SETUP_STEP_PATHS } from '@/app/utils/settings'
import {
  COMPANY_SETUP_STEPS,
  type TCompanySetupStep
} from '@/models/company/utils'

const STEP_CONTENT: Record<
  TCompanySetupStep,
  { title: string; description: string; action: string }
> = {
  device: {
    title: 'Cadastrar o relógio de ponto',
    description:
      'O modelo, o endereço na rede da loja e o acesso de administrador do relógio.',
    action: 'Cadastrar'
  },
  company: {
    title: 'Preencher os dados da empresa',
    description:
      'O nome, o endereço, o CNPJ ou CPF e o responsável, que vão para o relógio. Na migração de outro sistema, podem ser trazidos do relógio.',
    action: 'Preencher'
  },
  'overtime-bands': {
    title: 'Definir os adicionais de hora extra',
    description:
      'O adicional de cada tipo de dia, como está na convenção ou no acordo coletivo.',
    action: 'Definir'
  }
}

export const SetupSteps = ({
  missingSteps
}: {
  missingSteps: TCompanySetupStep[]
}) => {
  const [nextStep] = missingSteps
  return (
    <ol className="flex flex-col">
      {COMPANY_SETUP_STEPS.map((step, index) => {
        const { title, description, action } = STEP_CONTENT[step]
        const isDone = !missingSteps.includes(step)
        const isNext = step === nextStep
        return (
          <li
            key={step}
            aria-current={isNext ? 'step' : undefined}
            className={cn(
              'grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 border-t py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]',
              isNext && 'rounded-lg border-transparent bg-muted px-4'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex size-7 items-center justify-center rounded-full text-sm font-semibold',
                isDone
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-foreground/30',
                isNext && 'border-foreground'
              )}
            >
              {isDone ? <Check className="size-4" /> : index + 1}
            </span>
            <div className="flex flex-col gap-1">
              <p className="font-medium">
                {title}
                {isDone && <span className="sr-only"> (concluído)</span>}
              </p>
              <p className="text-sm text-muted-foreground">{description}</p>
            </div>
            <Link
              href={COMPANY_SETUP_STEP_PATHS[step]}
              className={cn(
                buttonVariants({
                  variant: isNext ? 'default' : 'outline',
                  size: 'sm'
                }),
                'col-start-2 justify-self-start sm:col-start-3'
              )}
            >
              {isDone ? 'Ver' : action}
              <span className="sr-only">{`: ${title}`}</span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}
