import { hasCreateParameter } from '@/app/utils/create-link'

import { MainContent } from './_components/main-content'
import { getShiftPatternsPageData } from './data'

const ShiftPatterns = async ({ searchParams }: PageProps<'/escalas'>) => {
  const data = await getShiftPatternsPageData()
  return (
    <MainContent
      {...data}
      openCreate={hasCreateParameter(await searchParams)}
    />
  )
}

export default ShiftPatterns
