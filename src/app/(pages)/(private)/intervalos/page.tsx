import { MainContent } from './_components/main-content'
import { getBreaksPageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const Breaks = async ({ searchParams }: PageProps<'/intervalos'>) => {
  const { nome, cargo, situacao, contrato, grupo, funcao, data, horario } =
    await searchParams
  const pageData = await getBreaksPageData({
    name: getFirstValue(nome),
    position: getFirstValue(cargo),
    status: getFirstValue(situacao),
    contractType: getFirstValue(contrato),
    group: getFirstValue(grupo),
    jobFunction: getFirstValue(funcao),
    date: getFirstValue(data),
    time: getFirstValue(horario)
  })
  return <MainContent {...pageData} />
}

export default Breaks
