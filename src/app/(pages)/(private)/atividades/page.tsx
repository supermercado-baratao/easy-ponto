import { MainContent } from './_components/main-content'
import { getActivitiesPageData } from './data'

const FIELDS = ['inicio', 'fim', 'membro', 'funcionario', 'tipo', 'pagina']

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const Activities = async ({ searchParams }: PageProps<'/atividades'>) => {
  const parameters = await searchParams
  const data = await getActivitiesPageData(
    Object.fromEntries(
      FIELDS.map((field) => [field, getFirstValue(parameters[field])])
    )
  )
  return <MainContent {...data} />
}

export default Activities
