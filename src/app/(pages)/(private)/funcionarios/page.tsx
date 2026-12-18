import { MainContent } from './_components/main-content'
import { getUsersPageData } from './data'

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const Users = async ({ searchParams }: PageProps<'/funcionarios'>) => {
  const { nome, cargo, situacao, contrato, grupo, funcao, escala } =
    await searchParams
  const data = await getUsersPageData({
    name: getFirstValue(nome),
    position: getFirstValue(cargo),
    status: getFirstValue(situacao),
    contractType: getFirstValue(contrato),
    group: getFirstValue(grupo),
    jobFunction: getFirstValue(funcao),
    shiftPattern: getFirstValue(escala)
  })
  return <MainContent {...data} />
}

export default Users
