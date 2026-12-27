import { MainContent } from './_components/main-content'
import { getPendingItemsPageData } from './data'

const FIELDS = ['aba', 'grupo', 'pagina']

const getFirstValue = (
  value: string | string[] | undefined
): string | undefined => (Array.isArray(value) ? value[0] : value)

const PendingItems = async ({ searchParams }: PageProps<'/pendencias'>) => {
  const parameters = await searchParams
  const data = await getPendingItemsPageData(
    Object.fromEntries(
      FIELDS.map((field) => [field, getFirstValue(parameters[field])])
    )
  )
  return <MainContent {...data} />
}

export default PendingItems
