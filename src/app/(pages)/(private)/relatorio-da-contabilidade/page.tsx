import { MainContent } from './_components/main-content'
import { getAccountingReportPageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const AccountingReport = async ({
  searchParams
}: PageProps<'/relatorio-da-contabilidade'>) => {
  const { inicio, fim } = await searchParams
  const data = await getAccountingReportPageData({
    initialDate: getFirstValue(inicio),
    finalDate: getFirstValue(fim)
  })
  return <MainContent {...data} />
}

export default AccountingReport
