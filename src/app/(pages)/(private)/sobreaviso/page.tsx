import { MainContent } from './_components/main-content'
import { getStandbyPageData } from './data'

const StandbyPeriods = async ({ searchParams }: PageProps<'/sobreaviso'>) => {
  const { mes } = await searchParams
  const data = await getStandbyPageData({
    month: Array.isArray(mes) ? mes[0] : mes
  })
  return <MainContent {...data} />
}

export default StandbyPeriods
