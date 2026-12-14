import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'

// Left out of /trocar-senha, where the landing page sends a signed-in account back (#252)
export const BackToStartLink = () => (
  <Link
    href="/"
    className={buttonVariants({
      variant: 'ghost',
      size: 'sm',
      className: 'self-start'
    })}
  >
    <ArrowLeft aria-hidden="true" />
    Voltar para o início
  </Link>
)
