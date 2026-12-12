import { MainContent } from './_components/main-content'
import { getEmployeeRequestsPageData } from './data'

const EmployeeRequests = async ({
  searchParams
}: PageProps<'/solicitacoes'>) => {
  const { situacao } = await searchParams
  const data = await getEmployeeRequestsPageData(
    Array.isArray(situacao) ? situacao[0] : situacao
  )
  return <MainContent {...data} />
}

export default EmployeeRequests
