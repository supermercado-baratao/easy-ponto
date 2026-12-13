import { MainContent } from './_components/main-content'
import { getSignaturesPageData } from './data'

const TimeSheetSignatures = async ({
  searchParams
}: PageProps<'/assinaturas'>) => {
  const { mes } = await searchParams
  const data = await getSignaturesPageData(Array.isArray(mes) ? mes[0] : mes)
  return <MainContent {...data} />
}

export default TimeSheetSignatures
