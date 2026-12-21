import { hasCreateParameter } from '@/app/utils/create-link'

import { MainContent } from './_components/main-content'
import { getJobFunctionsPageData } from './data'

const JobFunctions = async ({ searchParams }: PageProps<'/funcoes'>) => {
  const data = await getJobFunctionsPageData()
  return (
    <MainContent
      {...data}
      openCreate={hasCreateParameter(await searchParams)}
    />
  )
}

export default JobFunctions
