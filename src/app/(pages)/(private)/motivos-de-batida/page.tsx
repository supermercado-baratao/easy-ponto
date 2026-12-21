import { hasCreateParameter } from '@/app/utils/create-link'

import { MainContent } from './_components/main-content'
import { getPunchReasonsPageData } from './data'

const PunchReasons = async ({
  searchParams
}: PageProps<'/motivos-de-batida'>) => {
  const data = await getPunchReasonsPageData()
  return (
    <MainContent
      {...data}
      openCreate={hasCreateParameter(await searchParams)}
    />
  )
}

export default PunchReasons
