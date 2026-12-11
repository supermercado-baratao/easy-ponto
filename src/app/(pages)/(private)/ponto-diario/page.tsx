import { MainContent } from './_components/main-content'
import { getDailyAttendancePageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const DailyAttendance = async ({
  searchParams
}: PageProps<'/ponto-diario'>) => {
  const { nome, cargo, situacao, contrato, grupo, funcao, data, estado } =
    await searchParams
  const pageData = await getDailyAttendancePageData({
    name: getFirstValue(nome),
    position: getFirstValue(cargo),
    status: getFirstValue(situacao),
    contractType: getFirstValue(contrato),
    group: getFirstValue(grupo),
    jobFunction: getFirstValue(funcao),
    date: getFirstValue(data),
    attendance: getFirstValue(estado)
  })
  return <MainContent {...pageData} />
}

export default DailyAttendance
