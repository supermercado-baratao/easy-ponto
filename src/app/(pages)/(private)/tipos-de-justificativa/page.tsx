import { hasCreateParameter } from '@/app/utils/create-link'

import { MainContent } from './_components/main-content'
import { getJustificationTypesPageData } from './data'

const JustificationTypes = async ({
  searchParams
}: PageProps<'/tipos-de-justificativa'>) => {
  const data = await getJustificationTypesPageData()
  return (
    <MainContent
      {...data}
      openCreate={hasCreateParameter(await searchParams)}
    />
  )
}

export default JustificationTypes
