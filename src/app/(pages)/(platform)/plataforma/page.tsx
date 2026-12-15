import Link from 'next/link'

import { Typography } from '@/app/components/ui/custom/typography'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { CREATE_COMPANY_PATH } from '@/app/utils/platform'

import { CompaniesTable } from './_components/companies-table'
import { getPlatformPageData } from './data'

const Platform = async () => {
  const { companies } = await getPlatformPageData()

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Typography component="h1" variant="h4">
            Empresas da plataforma
          </Typography>
          <Typography component="p" variant="base" muted>
            As empresas que usam o Easy Ponto. Aqui você vê só os dados de cada
            empresa: os registros de ponto ficam visíveis apenas para os membros
            dela.
          </Typography>
        </div>
        <Link href={CREATE_COMPANY_PATH} className={buttonVariants()}>
          Cadastrar empresa
        </Link>
      </div>
      <CompaniesTable companies={companies} />
    </main>
  )
}

export default Platform
