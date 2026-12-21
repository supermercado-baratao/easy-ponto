import { MainContent } from './_components/main-content'
import { getShiftPatternsPageData } from './data'

// "Cadastrar escala" of the employee's links opens the form here (#299)
const ShiftPatterns = async ({ searchParams }: PageProps<'/escalas'>) => {
  const { nova } = await searchParams
  const data = await getShiftPatternsPageData()
  return <MainContent {...data} openCreate={nova !== undefined} />
}

export default ShiftPatterns
